import {
  cubicFeet,
  type FeeBook,
  type Micros,
  type Parcel,
  type ProductType,
} from '@pennytold/fees';
import { categoryOf, readRows, type CostRow, type FeeRow, type StockRow } from '../files/seller.ts';
import { readAds, readBatches, type Refused } from '../files/family.ts';
import { decode, key, table } from '../files/text.ts';
import { isXlsx, readXlsx } from '../files/xlsx.ts';
import type { Cents } from '../money.ts';
import { PLACES, type Place } from './places.ts';
import { missingDays, SettlementReader, type Trouble } from './amazon.ts';
import { readChannel, shapeOf } from './channels.ts';
import type { Batch } from './costs.ts';
import { dayNumber, dayText, Ledger } from './ledger.ts';
import {
  lostLooks,
  readReturns,
  resoldShares,
  returnLooks,
  sizeLooks,
  type LostLook,
  type ReturnLook,
  type ReturnRow,
  type SizeLook,
} from './look.ts';
import { byMonth, monthAfter, type Months } from './months.ts';
import {
  results,
  type Bill,
  type Key,
  type ProductFacts,
  type Result,
  type Shop,
} from './results.ts';

/** One client: everything that was read from its files and typed in by a person. */

export type Recognised =
  | 'settlement'
  | 'shopify'
  | 'ebay'
  | 'walmart'
  | 'feePreview'
  | 'inventory'
  | 'costs'
  | 'batches'
  | 'ads'
  | 'returns'
  | 'lost'
  | 'unknown';
export interface FileReport {
  readonly name: string;
  readonly kind: Recognised;
  readonly lines: number;
  readonly troubles: readonly Trouble[];
  readonly refused: readonly Refused[];
}
/** A bill the owner pays outside Amazon, once or every month. */
export interface OwnBill {
  readonly id: string;
  readonly name: string;
  readonly cents: Cents;
  readonly from: string;
  /** Last month, or null when it goes on. A single bill has the same month twice. */
  readonly to: string | null;
  readonly keys: readonly Key[];
  readonly stays: boolean;
  /** 'known' when the way of splitting is sure, 'unsure' when it is only a fair guess. */
  readonly trust: 'known' | 'unsure';
}
export interface Settings {
  readonly home: string;
  readonly bills: readonly OwnBill[];
  /** Typed costs per unit, for products without a sheet. */
  readonly costs: Readonly<Record<string, Micros | null>>;
  readonly suppliers: Readonly<Record<string, string>>;
  /** What a person said an unknown line is, by "transaction|type|line". */
  readonly understood: Readonly<Record<string, string>>;
}
export const NO_SETTINGS: Settings = {
  home: 'USD',
  bills: [],
  costs: {},
  suppliers: {},
  understood: {},
};

export interface Item {
  readonly sku: string;
  readonly name: string;
  readonly parcel: Parcel | null;
  readonly category: string;
  readonly type: ProductType;
  readonly price: Micros | null;
}

export class ClientBook {
  readonly ledger = new Ledger();
  readonly reports: FileReport[] = [];
  private readonly fees = new Map<string, FeeRow>();
  private readonly stock = new Map<string, StockRow>();
  private readonly sheet = new Map<string, CostRow>();
  private batches: Batch[] = [];
  private readonly ads = new Map<string, Map<string, Cents>>();
  private returned: ReturnRow[] = [];
  private lostBytes: Uint8Array | null = null;
  private now: Settings;
  private readonly book: FeeBook;
  private memo: { shop: Shop; items: Map<string, Item> } | null = null;

  constructor(book: FeeBook, settings: Settings = NO_SETTINGS) {
    this.book = book;
    this.now = settings;
  }
  get settings(): Settings {
    return this.now;
  }
  set settings(s: Settings) {
    this.now = s;
    this.memo = null;
  }

  /** Recognises a file by its columns and reads it. Nothing it doesn't know is dropped silently. */
  async add(name: string, bytes: Uint8Array): Promise<FileReport> {
    const report = await this.read(name, bytes);
    this.reports.push(report);
    this.memo = null;
    return report;
  }
  private async read(name: string, bytes: Uint8Array): Promise<FileReport> {
    const say = (
      kind: Recognised,
      lines: number,
      troubles: readonly Trouble[] = [],
      refused: readonly Refused[] = [],
    ): FileReport => ({ name, kind, lines, troubles, refused });
    if (!isXlsx(bytes)) {
      const head = decode(bytes.subarray(0, 40_000));
      if (SettlementReader.looksRight(head)) {
        const before = this.ledger.size;
        const r = new SettlementReader(this.ledger, name);
        const text = new TextDecoder(encodingOf(bytes));
        // In pieces, so that a large file never exists twice as text.
        for (let i = 0; i < bytes.length; i += 1 << 20)
          r.push(
            text.decode(bytes.subarray(i, i + (1 << 20)), { stream: i + (1 << 20) < bytes.length }),
          );
        r.end();
        return say('settlement', this.ledger.size - before, r.troubles);
      }
      const channel = shapeOf(head);
      if (channel && channel !== 'amazon') {
        const before = this.ledger.size;
        const troubles = readChannel(this.ledger, name, decode(bytes));
        return say(channel, this.ledger.size - before, troubles);
      }
      const back = readReturns(bytes);
      if (back) {
        this.returned.push(...back);
        return say('returns', back.length);
      }
      if (lostLooks(new Ledger(), bytes)) {
        this.lostBytes = bytes;
        return say('lost', table(decode(bytes)).length - 1);
      }
    }
    const rows = isXlsx(bytes) ? await readXlsx(bytes) : table(decode(bytes));
    const keys = (rows[0] ?? []).map(key);
    if (keys.includes('month') && (keys.includes('spend') || keys.includes('total-spend'))) {
      const a = readAds(rows);
      if (a) {
        for (const [month, row] of a.ads) this.ads.set(month, row);
        return say('ads', rows.length - 1, [], a.refused);
      }
    }
    const b = readBatches(rows, this.settings.home);
    if (b) {
      const mine = new Set(b.batches.map((x) => x.sku));
      this.batches = [...this.batches.filter((x) => !mine.has(x.sku)), ...b.batches];
      return say('batches', b.batches.length, [], b.refused);
    }
    const s = readRows(name, rows);
    if (s.kind === 'feePreview') for (const r of s.fees) this.fees.set(r.sku, r);
    if (s.kind === 'inventory') for (const r of s.stock) this.stock.set(r.sku, r);
    if (s.kind === 'costs')
      for (const r of s.costs)
        if (r.cost !== null || !this.sheet.has(r.sku)) this.sheet.set(r.sku, r);
    return say(s.kind, s.rows);
  }

  /** The last day anything in the files happened. The engine has no clock. */
  get today(): string {
    let last = 0;
    this.ledger.each((_, __, ___, ____, day) => {
      if (day > last) last = day;
    });
    for (const p of this.ledger.payouts) if (p.end) last = Math.max(last, dayNumber(p.end) - 1);
    return dayText(last);
  }
  get currencies(): string[] {
    return [...new Set(this.ledger.payouts.map((p) => p.currency))].sort();
  }
  gaps(): Trouble[] {
    return missingDays(this.ledger.payouts);
  }

  /** Everything put together for the results. Worked out once per change. */
  shop(): { shop: Shop; items: Map<string, Item> } {
    if (this.memo) return this.memo;
    this.ledger.kinds.forEach((k, i) => {
      const said = this.settings.understood[lineName(k)];
      if (said !== undefined && said !== k.place)
        this.ledger.explain(
          i,
          (PLACES as readonly string[]).includes(said) ? (said as Place) : null,
        );
    });
    const today = this.today;
    const months = byMonth(this.ledger, this.settings.home);
    const items = new Map<string, Item>();
    const products = new Map<string, ProductFacts>();
    const resold = resoldShares(this.returned);
    const batches: Batch[] = [...this.batches];
    const withBatch = new Set(batches.map((b) => b.sku));
    const skus = new Set<string>([
      ...[...months.cells.values()].flatMap((r) => [...r.keys()]),
      ...this.fees.keys(),
    ]);
    for (const sku of skus) {
      const f = this.fees.get(sku);
      const s = this.stock.get(sku);
      const price = f?.price ?? s?.price ?? null;
      const { category } = categoryOf(
        this.book,
        f?.group ?? s?.group ?? '',
        price,
        f?.commission ?? null,
        today,
      );
      const parcel = f?.parcel ?? null;
      items.set(sku, {
        sku,
        name: f?.name ?? s?.name ?? sku,
        parcel,
        category,
        type: category === 'Clothing and Accessories' ? 'apparel' : 'nonApparel',
        price,
      });
      products.set(sku, {
        sku,
        name: f?.name ?? s?.name ?? sku,
        cubicFeet: parcel ? cubicFeet(parcel) : null,
        ...(resold.has(sku) ? { resold: resold.get(sku) } : {}),
      });
      if (withBatch.has(sku)) continue;
      const typed = this.settings.costs[sku];
      const each =
        typed !== undefined ? typed : (this.sheet.get(sku) ?? this.sheet.get(f?.asin ?? ''))?.cost;
      if (each !== null && each !== undefined)
        batches.push({
          sku,
          day: '2000-01-01',
          units: null,
          goods: each,
          freight: 0,
          duty: 0,
          prep: 0,
        });
    }
    const paidUntil = this.ledger.payouts
      .filter((p) => p.channel === 'amazon' && p.currency === this.settings.home && p.end)
      .reduce((a, p) => (p.end > a ? p.end : a), '');
    this.memo = {
      shop: {
        months,
        products,
        batches,
        bills: this.bills(months),
        today,
        paidUntil: paidUntil || undefined,
      },
      items,
    };
    return this.memo;
  }
  private bills(months: Months): Bill[] {
    const out: Bill[] = [];
    for (const month of months.cells.keys()) {
      for (const b of this.settings.bills)
        if (b.from <= month && (b.to === null || month <= b.to))
          out.push({
            id: b.id,
            name: b.name,
            month,
            cents: b.cents,
            keys: b.keys,
            stays: b.stays,
            loose: b.trust === 'known' ? 0.12 : 0.9,
          });
      const named = this.ads.get(month);
      if (!named) continue;
      // The report names products. What the payout charged beyond it was for the whole shop.
      const sum = [...named.values()].reduce((a, x) => a + x, 0);
      const charged = -months.pool
        .filter((p) => p.month === month && p.place === 'adverts')
        .reduce((a, p) => a + p.cents, 0);
      out.push({
        id: 'adverts',
        name: 'Adverts by product',
        month,
        cents: sum,
        keys: ['sales'],
        exact: named,
        stays: false,
        loose: 0,
        fromPayout: charged >= sum,
      });
      if (charged > sum)
        out.push({
          id: 'advertsRest',
          name: 'Adverts for the whole shop',
          month,
          cents: charged - sum,
          keys: ['sales', 'units'],
          stays: false,
          loose: 0.9,
          fromPayout: true,
        });
    }
    return out;
  }
  results(month: string, asOf?: string): Result[] {
    const { shop } = this.shop();
    return results(shop, month, asOf ?? shop.today);
  }
  /** Months with sales, oldest first. The running one is the last. */
  months(): string[] {
    const { shop } = this.shop();
    const all = [...shop.months.cells]
      .filter(([, row]) => [...row.values()].some((c) => c.units > 0))
      .map(([m]) => m)
      .sort();
    return all.filter((m) => m <= monthAfter(shop.today.slice(0, 7)));
  }
  looks(): { size: SizeLook[]; returns: ReturnLook[]; lost: LostLook[] } {
    const { items, shop } = this.shop();
    const sized = new Map(
      [...items].flatMap(([sku, i]) =>
        i.parcel && i.price !== null
          ? [
              [
                sku,
                { parcel: i.parcel, category: i.category, type: i.type, price: i.price },
              ] as const,
            ]
          : [],
      ),
    );
    return {
      size: sizeLooks(this.ledger, this.book, sized, this.settings.home),
      returns:
        this.returned.length > 0
          ? returnLooks(this.ledger, this.returned, dayNumber(shop.today))
          : [],
      lost: this.lostBytes ? (lostLooks(this.ledger, this.lostBytes) ?? []) : [],
    };
  }
}
/** The name under which a person's explanation of a line is kept. */
export const lineName = (k: { transaction: string; type: string; line: string }): string =>
  `${k.transaction}|${k.type}|${k.line}`;
function encodingOf(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return 'utf-16le';
  try {
    // A multi-byte letter may be cut at the end of the sample, so leave off the last few bytes.
    new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, Math.min(b.length, 200_000)), {
      stream: true,
    });
    return 'utf-8';
  } catch {
    return 'windows-1252';
  }
}
