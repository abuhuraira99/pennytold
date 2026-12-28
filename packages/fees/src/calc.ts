import type { Day, FeeBook, Row, Table } from './book.ts';

/**
 * Money here is a whole number of micros, millionths of a dollar, because storage for one small
 * item is a fraction of a cent. Fees that Amazon prints are whole cents and stay whole cents.
 */
export type Micros = number;
export const CENT: Micros = 10_000;
export const DOLLAR: Micros = 1_000_000;

/** "3.75" to micros, without passing through a floating point product. */
const MONEY = new Map<string, Micros>();
export function micros(printed: string): Micros {
  const known = MONEY.get(printed);
  if (known !== undefined) return known;
  const m = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(printed);
  if (!m) throw new Error(`Not an amount: ${printed}`);
  const n = Number(m[2]) * DOLLAR + Number((m[3] ?? '').padEnd(6, '0'));
  const value = m[1] ? -n : n;
  if (MONEY.size < 10_000) MONEY.set(printed, value);
  return value;
}

/** Halves go away from zero, as on an invoice. */
export function round(n: number): number {
  const r = n < 0 ? -Math.round(-n) : Math.round(n);
  return r === 0 ? 0 : r;
}
/** `amount` × `rate`, where the rate is a printed decimal such as "3.5" percent. Exact, then rounded. */
export function percentOf(amount: Micros, printed: string, to: Micros = 1): Micros {
  let known = PERCENTS.get(printed);
  if (!known) {
    const [whole = '0', part = ''] = printed.split('.');
    known = [Number(whole + part), 100 * 10 ** part.length];
    PERCENTS.set(printed, known);
  }
  const product = amount * known[0];
  const scale = known[1] * to;
  if (Number.isSafeInteger(product)) {
    const whole = Math.trunc(product / scale);
    const rest = product - whole * scale;
    return (whole + (Math.abs(rest) * 2 >= scale ? Math.sign(product) : 0)) * to;
  }
  const big = BigInt(amount) * BigInt(known[0]);
  const by = BigInt(scale);
  const half = big < 0n ? -by / 2n : by / 2n;
  return Number((big + half) / by) * to;
}
const PERCENTS = new Map<string, readonly [number, number]>();

const text = (r: Row, key: string): string => {
  const v = r[key];
  if (typeof v !== 'string')
    throw new Error(`The fee file has no "${key}" in ${JSON.stringify(r)}`);
  return v;
};
const numberOr = (r: Row, key: string, other: number): number =>
  r[key] === null || r[key] === undefined ? other : Number(r[key]);

/** The packed item. Sides in inches in any order, weight in ounces on a scale. */
export interface Parcel {
  readonly sides: readonly [number, number, number];
  readonly ounces: number;
}

export type Group = 'standard' | 'bulky' | 'oversize';
export interface Size {
  readonly tier: string;
  readonly group: Group;
  /** The weight Amazon charges by. */
  readonly ounces: number;
  readonly byVolume: boolean;
  readonly volumeOunces: number;
  readonly longest: number;
  readonly median: number;
  readonly shortest: number;
}

/** Sides and weights are measurements. They get a tolerance far below what a ruler shows. */
const EPS = 1e-7;

/** Longest, median and shortest side. */
export function sorted(p: Parcel): [number, number, number] {
  const [x, y, z] = p.sides;
  const most = Math.max(x, y, z);
  const least = Math.min(x, y, z);
  // Not by subtraction: 0.75 must stay exactly 0.75.
  const middle = Math.max(Math.min(x, y), Math.min(Math.max(x, y), z));
  return [most, middle, least];
}
export const cubicFeet = (p: Parcel): number => (p.sides[0] * p.sides[1] * p.sides[2]) / 1728;

/** The tables of one day, looked up once. Thousands of products share a handful of days. */
class OnDay {
  readonly tiers: readonly Tier[];
  readonly surcharge: string | null;
  readonly closed: ReadonlySet<string>;
  readonly referral: ReadonlyMap<string, Row>;
  private readonly fulfilment = new Map<ProductType, Map<Group, Table | null>>();
  private readonly tables = new Map<string, Table | null>();
  private readonly book: FeeBook;
  private readonly day: Day;
  constructor(book: FeeBook, day: Day) {
    this.book = book;
    this.day = day;
    const percent = book.find('surcharge', day)?.rows[0];
    const sizes = book.find('sizeTiers', day);
    if (!sizes) throw new Error(`No size tiers for ${day}`);
    this.tiers = tiersOf(sizes);
    this.surcharge = percent ? text(percent, 'percentOfFulfilmentFee') : null;
    this.closed = new Set(
      (book.find('lowPriceExclusions', day)?.rows ?? []).map((r) => text(r, 'category')),
    );
    this.referral = new Map(
      (book.find('referral', day)?.rows ?? []).map((r) => [text(r, 'category'), r]),
    );
  }
  fees(type: ProductType, group: Group): Table | null {
    let groups = this.fulfilment.get(type);
    if (!groups) this.fulfilment.set(type, (groups = new Map()));
    let t = groups.get(group);
    if (t === undefined)
      groups.set(group, (t = this.book.find('fulfilment', this.day, { product: type, group })));
    return t;
  }
  table(kind: string): Table | null {
    let t = this.tables.get(kind);
    if (t === undefined) this.tables.set(kind, (t = this.book.find(kind, this.day)));
    return t;
  }
}
const ON = new WeakMap<FeeBook, Map<Day, OnDay>>();
function on(book: FeeBook, day: Day): OnDay {
  let days = ON.get(book);
  if (!days) ON.set(book, (days = new Map()));
  let d = days.get(day);
  if (!d) {
    if (days.size > 3000) days.clear();
    days.set(day, (d = new OnDay(book, day)));
  }
  return d;
}

interface Tier {
  readonly tier: string;
  readonly group: Group;
  readonly unitOnly: boolean;
  readonly small: boolean;
  readonly upTo: number;
  readonly long: number;
  readonly mid: number;
  readonly short: number;
  readonly girth: number;
}
const TIERS = new WeakMap<Table, readonly Tier[]>();
function tiersOf(table: Table): readonly Tier[] {
  let list = TIERS.get(table);
  if (!list) {
    list = table.rows.map((r) => ({
      tier: text(r, 'tier'),
      group: text(r, 'group') as Group,
      unitOnly: r.chargedBy === 'unit weight',
      small: r.chargedBy === 'unit weight' && r.upToOz !== null,
      upTo: numberOr(r, 'upToOz', Infinity) + EPS,
      long: numberOr(r, 'longestIn', Infinity) + EPS,
      mid: numberOr(r, 'medianIn', Infinity) + EPS,
      short: numberOr(r, 'shortestIn', Infinity) + EPS,
      girth: numberOr(r, 'lengthPlusGirthIn', Infinity) + EPS,
    }));
    TIERS.set(table, list);
  }
  return list;
}

export function sizeOf(book: FeeBook, parcel: Parcel, day: Day): Size {
  const [long, mid, short] = sorted(parcel);
  let last: Size | null = null;
  const volumeStandard = ((long * mid * short) / 139) * 16;
  // Bulky and larger items count as at least two inches wide and high.
  const volumeLarge = ((long * Math.max(2, mid) * Math.max(2, short)) / 139) * 16;
  for (const t of on(book, day).tiers) {
    const volume = t.group === 'standard' ? volumeStandard : volumeLarge;
    const heavier = Math.max(parcel.ounces, volume);
    const inside =
      (t.small ? parcel.ounces : heavier) <= t.upTo &&
      long <= t.long &&
      mid <= t.mid &&
      short <= t.short &&
      long + 2 * (mid + short) <= t.girth;
    if (!inside && t.upTo !== Infinity) continue;
    last = {
      tier: t.tier,
      group: t.group,
      ounces: t.unitOnly ? parcel.ounces : heavier,
      byVolume: !t.unitOnly && volume > parcel.ounces + EPS,
      volumeOunces: volume,
      longest: long,
      median: mid,
      shortest: short,
    };
    if (inside) return last;
  }
  // The last row has no upper limit. Reaching this line means the file lost it.
  if (!last) throw new Error('The size tier table is empty');
  return last;
}

export type ProductType = 'nonApparel' | 'apparel' | 'dangerousGoods';
export interface FeeItem {
  readonly parcel: Parcel;
  /** One of Amazon's fee categories. */
  readonly category: string;
  readonly type: ProductType;
}

export interface Fulfilment {
  /** The printed fee, plus handling, without the surcharge. */
  readonly fee: Micros;
  /** The part of the fee for awkward shapes. */
  readonly handling: Micros;
  readonly surcharge: Micros;
  readonly total: Micros;
  readonly size: Size;
  readonly band: 'under10' | 'from10to50' | 'over50';
  readonly weight: string;
  readonly from: Day | null;
  readonly to: Day | null;
  readonly source: string;
  /** True when the day lies after the last one Amazon has published. */
  readonly beyond: boolean;
}

const stepped = (r: Row, base: string, ounces: number): Micros => {
  const step = r.step as { add: string; everyOz: string; aboveOz: string } | undefined;
  const fee = micros(text(r, base));
  if (!step) return fee;
  const n = Math.max(0, Math.ceil((ounces - Number(step.aboveOz)) / Number(step.everyOz) - EPS));
  return fee + n * micros(step.add);
};
const BY_TIER = new WeakMap<Table, Map<string, { upTo: number; row: Row }[]>>();
/** The row of a table for a size: the first one of its tier whose weight limit isn't passed. */
function rowFor(table: Table | null, size: Size): Row | null {
  if (!table) return null;
  let map = BY_TIER.get(table);
  if (!map) {
    map = new Map();
    for (const row of table.rows)
      for (const tier of Array.isArray(row.tiers) ? (row.tiers as string[]) : [String(row.tier)]) {
        const list = map.get(tier) ?? [];
        list.push({ upTo: numberOr(row, 'upToOz', Infinity) + EPS, row });
        map.set(tier, list);
      }
    BY_TIER.set(table, map);
  }
  return map.get(size.tier)?.find((x) => size.ounces <= x.upTo)?.row ?? null;
}

export function priceBand(
  book: FeeBook,
  category: string,
  price: Micros,
  day: Day,
): Fulfilment['band'] {
  if (price > 50 * DOLLAR) return 'over50';
  if (price >= 10 * DOLLAR) return 'from10to50';
  const closed = on(book, day).closed.has(category);
  return closed ? 'from10to50' : 'under10';
}

/** What Amazon charges to pick, pack and ship one unit on a day. */
export function fulfilment(book: FeeBook, item: FeeItem, price: Micros, day: Day): Fulfilment {
  const size = sizeOf(book, item.parcel, day);
  let used = day;
  let beyond = false;
  const today = on(book, day);
  let table = today.fees(item.type, size.group);
  if (!table) {
    // Past the last published day: keep the last rates and say so.
    const lastTable = book
      .all('fulfilment')
      .filter(
        (t) => t.product === item.type && t.group === size.group && t.to !== null && t.to < day,
      )
      .at(-1);
    if (!lastTable) throw new Error(`No fulfilment fee for ${day}`);
    table = lastTable;
    used = lastTable.to ?? day;
    beyond = true;
  }
  const row = rowFor(table, size);
  if (!row) throw new Error(`No fulfilment fee for ${size.tier} at ${size.ounces} oz on ${used}`);
  const band = priceBand(book, item.category, price, day);
  const handling = shapeHandling(book, size, day);
  const fee = stepped(row, band, size.ounces) + handling;
  // Amazon prints no rounding rule for the surcharge. It is rounded to the cent here.
  const surcharge = today.surcharge ? percentOf(fee, today.surcharge, CENT) : 0;
  return {
    fee,
    handling,
    surcharge,
    total: fee + surcharge,
    size,
    band,
    weight: text(row, 'weight'),
    from: table.from,
    to: table.to,
    source: table.source,
    beyond,
  };
}

/** Extra fees for very long, flat or wide items. */
function shapeHandling(book: FeeBook, size: Size, day: Day): Micros {
  if (size.group !== 'oversize') return 0;
  const fee = (kind: string): Micros => {
    const r = rowFor(on(book, day).table(kind), size);
    return r ? micros(text(r, 'fee')) : 0;
  };
  const girth = size.longest + 2 * (size.median + size.shortest);
  let sum = 0;
  if (size.shortest < 4 - EPS && size.median >= 25 - EPS) sum += fee('flatHandling');
  if (size.median > 43 + EPS) sum += fee('overhangHandling');
  if (size.longest > 96 + EPS || girth > 130 + EPS) sum += fee('overmaxHandling');
  return sum;
}

export interface Referral {
  readonly fee: Micros;
  /** The share of the price it came to. */
  readonly percent: number;
  readonly minimum: boolean;
}

/** Amazon's commission. `price` is everything the customer paid except tax. */
export function referral(book: FeeBook, category: string, price: Micros, day: Day): Referral {
  const rows = on(book, day).referral;
  const row = rows.get(category) ?? rows.get('Everything Else');
  if (!row) throw new Error('No referral table');
  let fee = 0;
  if (row.how === 'marginal') {
    let from = 0;
    for (const b of row.brackets as { upTo: string | null; percent: string }[]) {
      const to = b.upTo === null ? Infinity : micros(b.upTo);
      const part = Math.min(price, to) - from;
      if (part <= 0) break;
      fee += percentOf(part, b.percent);
      from = to;
    }
  } else if (row.how === 'wholePrice') {
    const b = (row.brackets as { upTo: string | null; percent: string }[]).find(
      (x) => x.upTo === null || price <= micros(x.upTo),
    );
    fee = percentOf(price, b?.percent ?? '15');
  } else fee = percentOf(price, text(row, 'percent'));
  fee = round(fee / CENT) * CENT;
  const least = typeof row.minimum === 'string' ? micros(row.minimum) : 0;
  const minimum = fee < least;
  if (minimum) fee = least;
  return { fee, percent: price > 0 ? Math.round((fee / price) * 1000) / 10 : 0, minimum };
}
export const categories = (book: FeeBook, day: Day): readonly string[] =>
  (book.find('referral', day)?.rows ?? []).map((r) => text(r, 'category'));

const CLOSING = new Set([
  'Media - Books, DVD, Music, Software, Video',
  'Video Game Consoles',
  'Video Games and Gaming Accessories',
]);
/** The fixed fee for books, discs and games. */
export function closing(book: FeeBook, category: string, day: Day): Micros {
  if (!CLOSING.has(category)) return 0;
  const r = book.find('closing', day)?.rows[0];
  return r ? micros(text(r, 'perUnit')) : 0;
}

/** What Amazon keeps of its commission when the customer is refunded in full. */
export function refundAdministration(
  book: FeeBook,
  category: string,
  commission: Micros,
  day: Day,
): Micros {
  if (category === 'Media - Books, DVD, Music, Software, Video') return 0;
  const r = book
    .find('refundAdministration', day)
    ?.rows.find((x) => typeof x.percentOfReferralFee === 'string');
  if (!r) return 0;
  return Math.min(
    percentOf(commission, text(r, 'percentOfReferralFee'), CENT),
    micros(text(r, 'cap')),
  );
}

/** Categories that keep a lower storage rate until 270 days. */
const SLOW = new Set([
  'Clothing and Accessories',
  'Footwear',
  'Backpacks, Handbags, and Luggage',
  'Jewelry',
  'Watches',
]);

/** Storage for one cubic foot in one month, for stock of one age. Per unit minimums come back apart. */
export interface StorageRate {
  readonly perCubicFoot: Micros;
  /** For stock older than a year the bill is at least `base` per cubic foot plus this much per unit. */
  readonly leastPerUnit: Micros;
  readonly base: Micros;
}
export interface StorageItem {
  readonly group: Group;
  readonly category: string;
  readonly dangerous: boolean;
  /** Storage utilisation in weeks. Only counts before February 2027. */
  readonly utilisationWeeks?: number | undefined;
}

export function storageRate(
  book: FeeBook,
  item: StorageItem,
  ageDays: number,
  day: Day,
): StorageRate {
  const month = Number(day.slice(5, 7));
  const peak = month >= 10;
  const std = item.group === 'standard';
  const age = (t: Table | null): Row | undefined =>
    t?.rows.find(
      (r) =>
        ageDays >= Number(r.ageDaysFrom) &&
        (r.ageDaysTo === null || ageDays <= Number(r.ageDaysTo)),
    );
  const tables = on(book, day);
  const unified = tables.table('storageByAge');
  if (unified) {
    const slow = SLOW.has(item.category);
    const key = slow
      ? `clothingShoesBagsJewelryWatches_${std ? 'standard' : 'oversize'}`
      : std
        ? 'standard'
        : 'bulkyAndOversize';
    const cell = (age(unified) ?? unified.rows[0])?.[key] as Record<string, string> | undefined;
    const youngest = unified.rows[0]?.[key] as Record<string, string> | undefined;
    if (!cell || !youngest) throw new Error('The storage table has no such column');
    let extra = 0;
    if (peak)
      extra += micros(
        text(
          book.find('storageByAgePeak', day)?.rows[0] ?? {},
          std ? 'standard' : 'bulkyAndOversize',
        ),
      );
    if (item.dangerous) {
      const r = book
        .find('storageByAgeDangerousGoods', day)
        ?.rows.find((x) => (x.period === 'Peak') === peak);
      if (r) extra += micros(text(r, std ? 'standard' : 'bulkyAndOversize'));
    }
    return {
      perCubicFoot: micros(cell.perCubicFoot ?? '0') + extra,
      base: micros(youngest.perCubicFoot ?? '0') + extra,
      leastPerUnit: typeof cell.plusPerUnit === 'string' ? micros(cell.plusPerUnit) : 0,
    };
  }
  const col = std ? 'standard' : 'oversize';
  let base: Micros;
  if (item.dangerous) {
    const r = book
      .find('storageDangerousGoods', day)
      ?.rows.find((x) => /^October/.test(String(x.months)) === peak);
    base = micros(text(r ?? {}, col));
  } else {
    const t = book.find('storage', day, {
      season: peak ? 'October to December' : 'January to September',
    });
    const weeks = item.utilisationWeeks ?? 0;
    // The surcharge for full shelves only touches stock older than 30 days.
    const at =
      ageDays <= 30 || weeks < 22
        ? 0
        : weeks < 28
          ? 1
          : weeks < 36
            ? 2
            : weeks < 44
              ? 3
              : weeks < 52
                ? 4
                : 5;
    base = micros((t?.rows[at]?.[col] as Record<string, string> | undefined)?.total ?? '0');
  }
  const surcharge = age(tables.table('agedSurcharge'));
  const spared = surcharge?.categoryExclusion === true && SLOW.has(item.category);
  if (!surcharge || spared) return { perCubicFoot: base, base, leastPerUnit: 0 };
  return {
    perCubicFoot: base + micros(text(surcharge, 'perCubicFoot')),
    base,
    leastPerUnit:
      typeof surcharge.perUnitMinimum === 'string' ? micros(surcharge.perUnitMinimum) : 0,
  };
}

/** The monthly bill for a number of units of one age. Rounded to the cent only when asked for. */
export function storageBill(rate: StorageRate, cubicFeetEach: number, units: number): Micros {
  const byVolume = rate.perCubicFoot * cubicFeetEach * units;
  const byUnit =
    rate.leastPerUnit > 0 ? (rate.base * cubicFeetEach + rate.leastPerUnit) * units : 0;
  return round(Math.max(byVolume, byUnit));
}

/** What Amazon charges for a returned unit. For most goods only above the category's threshold. */
export function returnsProcessing(
  book: FeeBook,
  item: FeeItem,
  day: Day,
): { fee: Micros; aboveThresholdOnly: boolean; threshold: number | null } {
  const worn = item.category === 'Clothing and Accessories' || item.category === 'Footwear';
  const size = sizeOf(book, item.parcel, day);
  const table = book.find('returnsProcessing', day, {
    product: worn ? 'apparel and shoes' : 'other',
  });
  let row = rowFor(table, size);
  if (!row && table) {
    // In the last two weeks of January the size tiers are new and this table is still the old one.
    const old = book.all('sizeTiers')[0]?.to;
    if (old) row = rowFor(table, sizeOf(book, item.parcel, old));
  }
  const threshold = book
    .find('returnThresholds', day)
    ?.rows.find((r) => r.category === item.category);
  return {
    fee: row ? stepped(row, 'fee', size.ounces) : 0,
    aboveThresholdOnly: !worn,
    threshold: worn || !threshold ? null : Number(threshold.thresholdPercent),
  };
}

/** The fee for running low, by days of supply. Exemptions are for the caller to check. */
export function lowInventory(book: FeeBook, size: Size, daysOfSupply: number, day: Day): Micros {
  if (daysOfSupply >= 28) return 0;
  const row = rowFor(book.find('lowInventory', day), size);
  if (!row) return 0;
  return micros(
    text(row, daysOfSupply < 14 ? 'days0to14' : daysOfSupply < 21 ? 'days14to21' : 'days21to28'),
  );
}

/** Range for sending a shipment to one place. */
export function placement(
  book: FeeBook,
  size: Size,
  day: Day,
): { from: Micros; to: Micros } | null {
  for (const group of ['standard', 'bulky']) {
    const row = rowFor(book.find('placement', day, { group }), size);
    if (row) {
      const m = row.minimalSplits as { from: string; to: string };
      return { from: micros(m.from), to: micros(m.to) };
    }
  }
  return null;
}

/** The fee for wrapping a bulky item that can't travel in its own box. By volume weight. */
export function packaging(book: FeeBook, size: Size, day: Day): Micros {
  if (size.group !== 'bulky') return 0;
  const row = book
    .find('packagingFee', day)
    ?.rows.find((r) => size.volumeOunces <= numberOr(r, 'upToOz', Infinity) + EPS);
  return row ? micros(text(row, 'fee')) : 0;
}

/** What it costs to have one unit sent back or thrown away. */
export function removal(book: FeeBook, size: Size, day: Day): Micros {
  const t = book.find('removal', day);
  if (!t) return 0;
  // Light standard items round up to a tenth of a pound, everything else to a whole pound.
  const lb = size.ounces / 16;
  const step = size.group === 'standard' && lb <= 1 ? 0.1 : 1;
  const ounces = Math.ceil(lb / step - EPS) * step * 16;
  const row = rowFor(t, { ...size, ounces });
  return row ? stepped(row, 'fee', ounces) : 0;
}
