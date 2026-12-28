import {
  CENT,
  DOLLAR,
  categories,
  referral,
  type Day,
  type FeeBook,
  type Micros,
  type Parcel,
} from '@pennytold/fees';
import { round } from '../money.ts';
import { typeFromFee, type CheckItem, type StockOfAge } from '../january.ts';
import { decode, key, number, table } from './text.ts';
import { isXlsx, readXlsx } from './xlsx.ts';
import { readBatches } from './family.ts';
import { eachUnit } from '../books/costs.ts';

/** The files the January check understands. */
export type FileKind = 'feePreview' | 'inventory' | 'costs';

export interface FeeRow {
  readonly sku: string;
  readonly asin: string;
  readonly name: string;
  readonly group: string;
  readonly price: Micros | null;
  readonly parcel: Parcel | null;
  readonly now: Micros | null;
  readonly next: Micros | null;
  readonly commission: Micros | null;
}
export interface StockRow {
  readonly sku: string;
  readonly asin: string;
  readonly name: string;
  readonly price: Micros | null;
  readonly unitsPerMonth: number | null;
  readonly stock: readonly StockOfAge[];
  readonly group: string;
}
export interface CostRow {
  readonly sku: string;
  readonly cost: Micros | null;
  readonly ads: Micros | null;
  readonly returnRate: number | null;
  readonly unitsPerMonth: number | null;
}
/** Something in the file that a person should know about. Nothing is skipped without one of these. */
export interface Note {
  readonly what:
    | 'otherStore'
    | 'otherCurrency'
    | 'noSku'
    | 'noSize'
    | 'badNumber'
    | 'twice'
    | 'costOfZero'
    | 'shortLine';
  readonly count: number;
  /** The first few, so they can be found again. */
  readonly examples: readonly string[];
}
export type ReadFile = {
  readonly name: string;
  readonly rows: number;
  readonly notes: readonly Note[];
} & (
  | { readonly kind: 'feePreview'; readonly fees: readonly FeeRow[] }
  | { readonly kind: 'inventory'; readonly stock: readonly StockRow[] }
  | { readonly kind: 'costs'; readonly costs: readonly CostRow[]; readonly used: readonly string[] }
  | { readonly kind: 'unknown'; readonly headers: readonly string[] }
);

const SKU = ['sku', 'seller-sku', 'msku', 'merchant-sku', 'item-sku'];
const COST = [
  'cost',
  'unit-cost',
  'product-cost',
  'cost-per-unit',
  'landed-cost',
  'cogs',
  'cost-of-goods',
  'cost-of-goods-sold',
  'buy-cost',
  'purchase-price',
  'supplier-cost',
  'what-it-costs-you',
  'item-cost',
  'cost-price',
];
const EXTRA = [
  'freight',
  'shipping',
  'inbound-shipping',
  'freight-per-unit',
  'duty',
  'duties',
  'prep',
  'prep-cost',
  'packaging',
  'labeling',
  'other-cost',
];
const ADS = [
  'ads',
  'ad-cost',
  'ads-per-sale',
  'ad-spend-per-unit',
  'ppc',
  'ad-cost-per-unit',
  'advertising',
];
const RETURNS = ['returns', 'return-rate', 'returns-rate', 'return'];
const UNITS = [
  'units-per-month',
  'monthly-units',
  'monthly-sales',
  'sales-per-month',
  'units-shipped-t30',
];

class Notes {
  private readonly map = new Map<Note['what'], { count: number; examples: string[] }>();
  add(what: Note['what'], example: string): void {
    const n = this.map.get(what) ?? { count: 0, examples: [] };
    n.count++;
    if (n.examples.length < 5 && example) n.examples.push(example);
    this.map.set(what, n);
  }
  list(): Note[] {
    return [...this.map].map(([what, n]) => ({ what, ...n }));
  }
}

const money = (cell: string | undefined): Micros | null => {
  const n = number(cell);
  return n === null ? null : round(n * DOLLAR);
};
const toInches = (unit: string): number =>
  /^c/i.test(unit)
    ? 1 / 2.54
    : /^mm|^milli/i.test(unit)
      ? 1 / 25.4
      : /^(?:f|')/i.test(unit)
        ? 12
        : /^m$|^met/i.test(unit)
          ? 39.3700787
          : 1;
const toOunces = (unit: string): number =>
  /^(?:oz|ounce)/i.test(unit)
    ? 1
    : /^k/i.test(unit)
      ? 35.27396195
      : /^mg|^millig/i.test(unit)
        ? 3.527396e-5
        : /^g/i.test(unit)
          ? 0.03527396195
          : 16;

function columns(header: readonly string[]): (names: readonly string[]) => number {
  const keys = header.map(key);
  return (names) => {
    for (const n of names) {
      const i = keys.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };
}

/** The header isn't always the first line: people put a title above their own sheets. */
function headerRow(rows: readonly string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const has = columns(rows[i] ?? []);
    if (has(SKU) >= 0 || (has(['asin']) >= 0 && (rows[i]?.length ?? 0) > 1)) return i;
  }
  return -1;
}

export function kindOf(header: readonly string[]): FileKind | null {
  const has = columns(header);
  if (has(['longest-side']) >= 0 && has(['item-package-weight']) >= 0) return 'feePreview';
  if (
    has(['units-shipped-t30']) >= 0 &&
    has(['inv-age-0-to-90-days', 'inv-age-0-to-30-days', 'available']) >= 0
  )
    return 'inventory';
  if ((has(SKU) >= 0 || has(['asin']) >= 0) && (has(COST) >= 0 || has(EXTRA) >= 0)) return 'costs';
  return null;
}

export async function readSellerFile(name: string, bytes: Uint8Array): Promise<ReadFile> {
  const rows = isXlsx(bytes) ? await readXlsx(bytes) : table(decode(bytes));
  return readRows(name, rows);
}

export function readRows(name: string, rows: readonly string[][]): ReadFile {
  // A list of deliveries has a line for each of them. What the newest one cost is what the next sale costs.
  const list = readBatches(rows);
  if (list && list.batches.length > 0) {
    const newest = new Map<string, (typeof list.batches)[number]>();
    for (const b of list.batches) {
      const old = newest.get(b.sku);
      if (!old || b.day >= old.day) newest.set(b.sku, b);
    }
    return {
      name,
      rows: rows.length - 1,
      notes: list.refused.length
        ? [
            {
              what: 'badNumber',
              count: list.refused.length,
              examples: list.refused.slice(0, 5).map((r) => r.text),
            },
          ]
        : [],
      kind: 'costs',
      used: ['goods', 'freight', 'duty', 'prep'],
      costs: [...newest].map(([sku, b]) => ({
        sku,
        cost: eachUnit(b),
        ads: null,
        returnRate: null,
        unitsPerMonth: null,
      })),
    };
  }
  const at = headerRow(rows);
  const header = rows[at < 0 ? 0 : at] ?? [];
  const kind = at < 0 ? null : kindOf(header);
  const body = rows.slice(at + 1);
  const notes = new Notes();
  const col = columns(header);
  const base = { name, rows: body.length };
  if (!kind)
    return {
      ...base,
      notes: [],
      kind: 'unknown',
      headers: header
        .map((h) => h.trim())
        .filter(Boolean)
        .slice(0, 12),
    };
  const seen = new Set<string>();
  const once = (id: string): boolean => {
    if (seen.has(id)) {
      notes.add('twice', id);
      return false;
    }
    seen.add(id);
    return true;
  };
  const get = (r: readonly string[], i: number): string => (i < 0 ? '' : (r[i] ?? '').trim());

  if (kind === 'feePreview') {
    const c = {
      sku: col(SKU),
      asin: col(['asin']),
      name: col(['product-name']),
      group: col(['product-group']),
      store: col(['amazon-store']),
      your: col(['your-price']),
      sales: col(['sales-price']),
      l: col(['longest-side']),
      m: col(['median-side']),
      s: col(['shortest-side']),
      unit: col(['unit-of-dimension']),
      w: col(['item-package-weight']),
      wu: col(['unit-of-weight']),
      cur: col(['currency']),
      now: col(['expected-fulfillment-fee-per-unit']),
      next: col(['expected-future-fulfillment-fee-per-unit']),
      ref: col(['estimated-referral-fee-per-unit']),
    };
    const fees: FeeRow[] = [];
    for (const r of body) {
      const sku = get(r, c.sku);
      if (!sku) {
        notes.add('noSku', get(r, c.name));
        continue;
      }
      const store = get(r, c.store);
      if (store && !/^(?:us|usa|amazon\.com|united states)$/i.test(store)) {
        notes.add('otherStore', `${sku} (${store})`);
        continue;
      }
      const cur = get(r, c.cur);
      if (cur && cur.toUpperCase() !== 'USD') {
        notes.add('otherCurrency', `${sku} (${cur})`);
        continue;
      }
      if (r.length < header.length - 2) notes.add('shortLine', sku);
      if (!once(sku)) continue;
      const side = toInches(get(r, c.unit));
      const n = [c.l, c.m, c.s].map((i) => number(get(r, i)));
      const w = number(get(r, c.w));
      const sized = n.every((x) => x !== null && x > 0) && w !== null && w > 0;
      if (!sized) notes.add('noSize', sku);
      const price = money(get(r, c.sales)) || money(get(r, c.your));
      if (!price) notes.add('badNumber', sku);
      fees.push({
        sku,
        asin: get(r, c.asin),
        name: get(r, c.name) || sku,
        group: get(r, c.group),
        price: price || null,
        parcel: sized
          ? {
              sides: [(n[0] ?? 0) * side, (n[1] ?? 0) * side, (n[2] ?? 0) * side],
              ounces: (w ?? 0) * toOunces(get(r, c.wu)),
            }
          : null,
        now: money(get(r, c.now)),
        next: money(get(r, c.next)),
        commission: money(get(r, c.ref)),
      });
    }
    return { ...base, notes: notes.list(), kind, fees };
  }

  if (kind === 'inventory') {
    const ages: [string[], number][] = [
      [['inv-age-181-to-270-days'], 225],
      [['inv-age-271-to-365-days'], 318],
      [['inv-age-365-plus-days', 'inv-age-366-to-455-days'], 400],
      [['inv-age-456-plus-days'], 500],
    ];
    const young: [string, number][] =
      col(['inv-age-0-to-30-days']) >= 0
        ? [
            ['inv-age-0-to-30-days', 15],
            ['inv-age-31-to-60-days', 45],
            ['inv-age-61-to-90-days', 75],
            ['inv-age-91-to-180-days', 135],
          ]
        : [
            ['inv-age-0-to-90-days', 45],
            ['inv-age-91-to-180-days', 135],
          ];
    const buckets = [
      ...young.map(([h, d]) => [col([h]), d] as const),
      ...ages.map(([h, d]) => [col(h), d] as const),
    ].filter(([i]) => i >= 0);
    const c = {
      sku: col(SKU),
      asin: col(['asin']),
      name: col(['product-name']),
      t30: col(['units-shipped-t30']),
      t90: col(['units-shipped-t90']),
      your: col(['your-price']),
      sales: col(['sales-price']),
      store: col(['marketplace']),
      group: col(['product-group']),
      available: col(['available']),
    };
    const stock: StockRow[] = [];
    for (const r of body) {
      const sku = get(r, c.sku);
      if (!sku) {
        notes.add('noSku', get(r, c.name));
        continue;
      }
      const store = get(r, c.store);
      if (store && !/^(?:us|usa|amazon\.com|united states)$/i.test(store)) {
        notes.add('otherStore', `${sku} (${store})`);
        continue;
      }
      if (!once(sku)) continue;
      const t30 = number(get(r, c.t30));
      const t90 = number(get(r, c.t90));
      const list = buckets
        .map(([i, ageDays]) => ({ units: number(get(r, i)) ?? 0, ageDays }))
        .filter((s) => s.units > 0);
      const available = number(get(r, c.available)) ?? 0;
      stock.push({
        sku,
        asin: get(r, c.asin),
        name: get(r, c.name) || sku,
        group: get(r, c.group),
        price: money(get(r, c.sales)) || money(get(r, c.your)) || null,
        // Three months smooth out a good or bad one. New products only have the last month.
        unitsPerMonth: t90 !== null && t30 !== null && t90 > t30 ? Math.round(t90 / 3) : t30,
        stock: list.length > 0 ? list : available > 0 ? [{ units: available, ageDays: 45 }] : [],
      });
    }
    return { ...base, notes: notes.list(), kind, stock };
  }

  const sku = col(SKU) >= 0 ? col(SKU) : col(['asin']);
  const cost = col(COST);
  const extras = EXTRA.map((e) => col([e])).filter((i) => i >= 0);
  const [ads, ret, units] = [col(ADS), col(RETURNS), col(UNITS)];
  const costs: CostRow[] = [];
  for (const r of body) {
    const id = get(r, sku);
    if (!id) {
      if (r.some((x) => x.trim() !== '')) notes.add('noSku', r.find((x) => x.trim() !== '') ?? '');
      continue;
    }
    if (!once(id)) continue;
    const raw = get(r, cost);
    const own = money(raw);
    if (raw !== '' && own === null) notes.add('badNumber', `${id}: ${raw}`);
    if (own === 0) notes.add('costOfZero', id);
    const more = extras.map((i) => money(get(r, i)));
    // An empty product cost stays empty, even when freight is filled in.
    const total = own === null ? null : own + more.reduce((a: number, b) => a + (b ?? 0), 0);
    const back = number(get(r, ret));
    costs.push({
      sku: id,
      cost: total !== null && total >= 0 ? total : null,
      ads: money(get(r, ads)),
      returnRate:
        back === null || back < 0
          ? null
          : Math.min(1, get(r, ret).includes('%') || back > 1 ? back / 100 : back),
      unitsPerMonth: number(get(r, units)),
    });
  }
  const used = [cost, ...extras, ads, ret, units]
    .filter((i) => i >= 0)
    .map((i) => (header[i] ?? '').trim());
  return { ...base, notes: notes.list(), kind: 'costs', costs, used };
}

/** Amazon's product groups and department names, matched to its fee categories. */
const GROUPS: readonly (readonly [RegExp, string])[] = [
  [/apparel|clothing|fashion/i, 'Clothing and Accessories'],
  [/shoe|footwear/i, 'Footwear'],
  [/jewel/i, 'Jewelry'],
  [/^gl_watch|watch/i, 'Watches'],
  [/luggage|handbag|backpack/i, 'Backpacks, Handbags, and Luggage'],
  [/grocery|gourmet|food|beverage/i, 'Grocery and Gourmet'],
  [/beauty|personal care|health|drugstore|vitamin/i, 'Beauty, Health and Personal Care'],
  [/baby/i, 'Baby Products'],
  [/pet/i, 'Pet Products'],
  [/video ?game/i, 'Video Games and Gaming Accessories'],
  [/toy|game/i, 'Toys and Games'],
  [/office|stationery/i, 'Office Products'],
  [/musical|instrument/i, 'Musical Instruments and AV Production'],
  [/book|dvd|music|movie|software|video/i, 'Media - Books, DVD, Music, Software, Video'],
  [/major appliance/i, 'Full-Size Appliances'],
  [/furniture/i, 'Furniture'],
  [/home improvement|tool|hardware/i, 'Tools and Home Improvement'],
  [/kitchen|dining|home/i, 'Home and Kitchen'],
  [/sport|outdoor/i, 'Sports and Outdoors'],
  [/lawn|garden|patio/i, 'Lawn and Garden'],
  [/automotive|powersport/i, 'Automotive and Powersports'],
  [/wireless|electronics? accessor|cell phone/i, 'Electronics Accessories'],
  [/^ce$|electronic|camera/i, 'Consumer Electronics'],
  [/computer|^pc/i, 'Computers'],
  [/industrial|scientific|biss/i, 'Business, Industrial, and Scientific Supplies'],
];

/**
 * Amazon's file has a department, which isn't always the fee category. When it also has the
 * commission, a category that doesn't reproduce that commission is replaced by one that does.
 */
export function categoryOf(
  book: FeeBook,
  group: string,
  price: Micros | null,
  commission: Micros | null,
  day: Day,
): { category: string; sure: boolean } {
  const byName =
    categories(book, day).find((c) => c.toLowerCase() === group.toLowerCase()) ??
    GROUPS.find(([p]) => p.test(group))?.[1];
  const fits = (c: string) =>
    price !== null &&
    commission !== null &&
    Math.abs(referral(book, c, price, day).fee - commission) <= 2 * CENT;
  if (price === null || commission === null || commission <= 0)
    return { category: byName ?? 'Everything Else', sure: false };
  if (byName && fits(byName)) return { category: byName, sure: true };
  const same = ['Everything Else', ...categories(book, day)].find(fits);
  return { category: same ?? byName ?? 'Everything Else', sure: false };
}

/** Puts the files together, one item per SKU. Later files add to earlier ones and never erase. */
export function gather(
  book: FeeBook,
  files: readonly ReadFile[],
  today: Day,
  defaults: { ads?: Micros | null; returnRate?: number | null } = {},
): {
  readonly items: CheckItem[];
  /** Rows of the cost sheet that match no product. */
  readonly strangers: string[];
  readonly unsureCategory: number;
} {
  const fees = new Map<string, FeeRow>();
  const stock = new Map<string, StockRow>();
  const costs = new Map<string, CostRow>();
  for (const f of files) {
    if (f.kind === 'feePreview') for (const r of f.fees) fees.set(r.sku, r);
    if (f.kind === 'inventory') for (const r of f.stock) stock.set(r.sku, r);
    if (f.kind === 'costs')
      for (const r of f.costs) {
        const known = costs.get(r.sku.toLowerCase());
        costs.set(r.sku.toLowerCase(), {
          sku: r.sku,
          cost: r.cost ?? known?.cost ?? null,
          ads: r.ads ?? known?.ads ?? null,
          returnRate: r.returnRate ?? known?.returnRate ?? null,
          unitsPerMonth: r.unitsPerMonth ?? known?.unitsPerMonth ?? null,
        });
      }
  }
  const used = new Set<string>();
  let unsureCategory = 0;
  const items: CheckItem[] = [];
  for (const sku of new Set([...fees.keys(), ...stock.keys()])) {
    const f = fees.get(sku);
    const s = stock.get(sku);
    const asin = f?.asin || s?.asin || '';
    // People keep costs by SKU or by ASIN.
    const by = costs.has(sku.toLowerCase()) ? sku.toLowerCase() : asin.toLowerCase();
    const c = costs.get(by);
    if (c) used.add(by);
    const price = f?.price ?? s?.price ?? null;
    const { category, sure } = categoryOf(
      book,
      f?.group || s?.group || '',
      price,
      f?.commission ?? null,
      today,
    );
    if (!sure) unsureCategory++;
    const parcel = f?.parcel ?? null;
    const type =
      (parcel && price && f?.now
        ? typeFromFee(book, { parcel, category, price }, f.now, today)
        : null) ?? (category === 'Clothing and Accessories' ? 'apparel' : 'nonApparel');
    items.push({
      id: sku,
      asin: asin || undefined,
      name: f?.name ?? s?.name ?? sku,
      price,
      parcel,
      category,
      type,
      cost: c?.cost ?? null,
      ads: c?.ads ?? defaults.ads ?? null,
      returnRate: c?.returnRate ?? defaults.returnRate ?? null,
      unitsPerMonth: s?.unitsPerMonth ?? c?.unitsPerMonth ?? null,
      stock: s ? s.stock : null,
      amazonNow: f?.now ?? null,
      amazonNext: f?.next ?? null,
    });
  }
  return { items, strangers: [...costs.keys()].filter((k) => !used.has(k)), unsureCategory };
}
