import {
  CENT,
  fulfilment,
  type FeeBook,
  type Micros,
  type Parcel,
  type ProductType,
} from '@pennytold/fees';
import { decode, key, number, table } from '../files/text.ts';
import type { Cents } from '../money.ts';
import { toDay } from './amazon.ts';
import { dayText, type Ledger } from './ledger.ts';

/** Charges worth a second look. Each has its evidence. None of them says that Amazon owes anything. */
export interface SizeLook {
  readonly what: 'size';
  readonly sku: string;
  /** What was charged per unit, most often. */
  readonly charged: Micros;
  /** What the owner's own measurements come to on the same days. */
  readonly expected: Micros;
  readonly units: number;
  readonly since: string;
  readonly difference: Cents;
  readonly tier: string;
  readonly lines: readonly number[];
}
export interface ReturnLook {
  readonly what: 'refundWithoutReturn';
  readonly sku: string;
  readonly order: string;
  readonly refunded: string;
  readonly cents: Cents;
  readonly days: number;
}
export interface LostLook {
  readonly what: 'lost';
  readonly sku: string;
  readonly units: number;
  readonly paidFor: number;
  readonly since: string;
}

/** Compares what was charged for delivery with what the measured parcel should cost, day by day. */
export function sizeLooks(
  ledger: Ledger,
  book: FeeBook,
  items: ReadonlyMap<
    string,
    { parcel: Parcel; category: string; type: ProductType; price: Micros }
  >,
  currency = 'USD',
): SizeLook[] {
  interface Seen {
    units: number;
    difference: Cents;
    since: number;
    charged: Map<Cents, number>;
    expected: Micros;
    tier: string;
    lines: number[];
  }
  const seen = new Map<number, Seen>();
  const fees = new Map<string, { fee: Cents; tier: string }>();
  const price = new Map<string, Cents>();
  ledger.each((_, cents, place, sku, __, quantity, order) => {
    if (place === 'price' && order >= 0 && sku >= 0)
      price.set(`${order}|${sku}`, Math.round(cents / Math.max(1, quantity)));
  });
  ledger.each((i, cents, place, sku, day, quantity, order, payout, kind) => {
    if (
      place !== 'delivery' ||
      sku < 0 ||
      cents >= 0 ||
      ledger.payouts[payout]?.currency !== currency
    )
      return;
    if (ledger.kinds[kind]?.line !== 'FBAPerUnitFulfillmentFee' || quantity > 1) return;
    const name = ledger.skus.list[sku] as string;
    const item = items.get(name);
    if (!item) return;
    const p = price.get(`${order}|${sku}`);
    const paid = p === undefined ? item.price : p * CENT;
    const memo = `${sku}|${day}|${paid}`;
    let own = fees.get(memo);
    if (!own) {
      const f = fulfilment(book, item, paid, dayText(day));
      fees.set(memo, (own = { fee: f.total / CENT, tier: f.size.tier }));
    }
    const difference = -cents - own.fee;
    // Two cents are rounding. Lower charges aren't worth a look.
    if (difference <= 2) return;
    const s = seen.get(sku) ?? {
      units: 0,
      difference: 0,
      since: day,
      charged: new Map<Cents, number>(),
      expected: own.fee * CENT,
      tier: own.tier,
      lines: [],
    };
    s.units++;
    s.difference += difference;
    s.since = Math.min(s.since, day);
    s.charged.set(-cents, (s.charged.get(-cents) ?? 0) + 1);
    if (s.lines.length < 50) s.lines.push(i);
    seen.set(sku, s);
  });
  return [...seen]
    .map(([sku, s]) => ({
      what: 'size' as const,
      sku: ledger.skus.list[sku] as string,
      charged: (([...s.charged].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0) as Cents) * CENT,
      expected: s.expected,
      units: s.units,
      since: dayText(s.since),
      difference: s.difference,
      tier: s.tier,
      lines: s.lines,
    }))
    .sort((a, b) => b.difference - a.difference);
}

/** Amazon's customer returns report: which orders really came back, and in what state. */
export interface ReturnRow {
  readonly order: string;
  readonly sku: string;
  readonly day: number;
  readonly sellable: boolean;
  readonly reason: string;
  readonly units: number;
}
export function readReturns(bytes: Uint8Array): ReturnRow[] | null {
  const rows = table(decode(bytes));
  const head = (rows[0] ?? []).map(key);
  const at = (n: string) => head.indexOf(n);
  if (at('order-id') < 0 || at('detailed-disposition') < 0 || at('return-date') < 0) return null;
  return rows.slice(1).flatMap((r) => {
    const day = toDay(r[at('return-date')] ?? '');
    if (day === null) return [];
    return [
      {
        order: r[at('order-id')] ?? '',
        sku: r[at('sku')] ?? '',
        day,
        sellable: /^sellable$/i.test((r[at('detailed-disposition')] ?? '').trim()),
        reason: r[at('reason')] ?? '',
        units: number(r[at('quantity')]) ?? 1,
      },
    ];
  });
}
/** Share of returned units that could be sold again, where at least a few came back. */
/** `gone` are refunds for which nothing ever came back. Those goods can't be sold again. */
export function resoldShares(
  rows: readonly ReturnRow[],
  least = 5,
  gone: readonly { readonly sku: string }[] = [],
): Map<string, number> {
  const by = new Map<string, { all: number; good: number }>();
  for (const g of gone) {
    const x = by.get(g.sku) ?? { all: 0, good: 0 };
    x.all++;
    by.set(g.sku, x);
  }
  for (const r of rows) {
    const x = by.get(r.sku) ?? { all: 0, good: 0 };
    x.all += r.units;
    if (r.sellable) x.good += r.units;
    by.set(r.sku, x);
  }
  return new Map([...by].filter(([, x]) => x.all >= least).map(([s, x]) => [s, x.good / x.all]));
}
/** Refunds older than `wait` days for which nothing came back and nothing was made good. */
export function returnLooks(
  ledger: Ledger,
  rows: readonly ReturnRow[],
  today: number,
  wait = 60,
): ReturnLook[] {
  const back = new Set<string>(rows.map((r) => r.order));
  const madeGood = new Set<number>();
  ledger.each((_, cents, place, __, ___, ____, order) => {
    if (place === 'madeGood' && cents > 0 && order >= 0) madeGood.add(order);
  });
  const first = rows.reduce((a, r) => Math.min(a, r.day), Infinity);
  const out: ReturnLook[] = [];
  ledger.each((_, cents, place, sku, day, __, order, ___, kind) => {
    if (
      place !== 'refund' ||
      order < 0 ||
      sku < 0 ||
      ledger.kinds[kind]?.line !== 'Principal' ||
      ledger.kinds[kind]?.type !== 'ItemPrice'
    )
      return;
    // Before the report begins nobody can know.
    if (day < first || today - day < wait || madeGood.has(order)) return;
    const name = ledger.orders.list[order] as string;
    if (back.has(name)) return;
    out.push({
      what: 'refundWithoutReturn',
      sku: ledger.skus.list[sku] as string,
      order: name,
      refunded: dayText(day),
      cents: -cents,
      days: today - day,
    });
  });
  return out.sort((a, b) => b.cents - a.cents);
}

/** Amazon's inventory ledger, adjustments only: units lost or damaged, and found again. */
export function lostLooks(ledger: Ledger, bytes: Uint8Array): LostLook[] | null {
  const rows = table(decode(bytes));
  const head = (rows[0] ?? []).map(key);
  const at = (...n: string[]) => n.map((x) => head.indexOf(x)).find((i) => i >= 0) ?? -1;
  const [sku, type, units, reason, date] = [
    at('msku', 'sku'),
    at('event-type'),
    at('quantity'),
    at('reason'),
    at('date', 'date-and-time'),
  ];
  if (sku < 0 || type < 0 || units < 0 || reason < 0) return null;
  // Lost and damaged take units away, found and corrected bring them back. Both have codes.
  const by = new Map<string, { units: number; since: number }>();
  for (const r of rows.slice(1)) {
    if (!/adjust/i.test(r[type] ?? '')) continue;
    if (!/^[MFEQDHKU56P]$/i.test((r[reason] ?? '').trim())) continue;
    const day = toDay(r[date] ?? '') ?? 0;
    const x = by.get(r[sku] ?? '') ?? { units: 0, since: day };
    x.units -= number(r[units]) ?? 0;
    x.since = Math.min(x.since, day);
    by.set(r[sku] ?? '', x);
  }
  const paid = new Map<string, number>();
  ledger.each((_, cents, place, s, ____, quantity) => {
    if (place === 'madeGood' && cents > 0 && s >= 0) {
      const name = ledger.skus.list[s] as string;
      paid.set(name, (paid.get(name) ?? 0) + Math.max(1, quantity));
    }
  });
  return [...by]
    .map(([s, x]) => ({
      what: 'lost' as const,
      sku: s,
      units: x.units,
      paidFor: paid.get(s) ?? 0,
      since: dayText(x.since),
    }))
    .filter((l) => l.units > l.paidFor)
    .sort((a, b) => b.units - b.paidFor - (a.units - a.paidFor));
}
