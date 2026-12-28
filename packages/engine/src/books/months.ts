import type { Cents } from '../money.ts';
import { dayNumber, dayText, type Ledger, type Line } from './ledger.ts';
import { NOT_PROFIT, PLACES, type Place } from './places.ts';

/** What the lines say about one product and the sales of one month. */
export interface Cell {
  readonly sku: string;
  readonly month: string;
  units: number;
  returned: number;
  /** Cents by place, signed as in the file: money in is positive. */
  readonly by: Partial<Record<Place, Cents>>;
}
/** A bill that names no product. It waits here until somebody decides how to share it. */
export interface PoolItem {
  readonly month: string;
  readonly place: Place;
  cents: Cents;
  lines: number;
}
export interface Unknown {
  readonly transaction: string;
  readonly type: string;
  readonly line: string;
  readonly currency: string;
  cents: Cents;
  lines: number;
  readonly example: number;
}
export interface Months {
  readonly currency: string;
  /** By month, then by product. */
  readonly cells: ReadonlyMap<string, ReadonlyMap<string, Cell>>;
  readonly pool: readonly PoolItem[];
  readonly unknown: readonly Unknown[];
  /** Tax, held money and transfers. Kept apart, because they are nobody's profit. */
  readonly apart: Readonly<Partial<Record<Place, Cents>>>;
  /** Refunds whose sale isn't in the files. They count in the month of the refund. */
  readonly orphans: number;
  /** For the returns forecast: each sale and how long its refund took, as day counts. */
  readonly sales: SalesDays;
  /** The day after which the files say nothing. */
  readonly lastDay: string;
  readonly firstDay: string;
}
export interface SalesDays {
  /** Units sold per product and day. */
  readonly sold: ReadonlyMap<string, ReadonlyMap<number, number>>;
  /** Per product: the day of the sale and the day of the refund, once per returned unit. */
  readonly back: ReadonlyMap<string, readonly (readonly [number, number])[]>;
}

/** Amazon bills a month's storage in the first weeks of the next one. */
const BILLED_LATER: ReadonlySet<Place> = new Set(['shelf', 'oldStock']);
export const monthOf = (day: string): string => day.slice(0, 7);
export function monthBefore(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
export function monthAfter(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
export function daysIn(month: string): number {
  return dayNumber(`${monthAfter(month)}-01`) - dayNumber(`${month}-01`);
}

/** The month whose result a line belongs to. */
export function countsIn(place: Place | null, posted: number, saleDay: number | null): string {
  if (saleDay !== null) return monthOf(dayText(saleDay));
  const day = dayText(posted);
  if (place && BILLED_LATER.has(place) && Number(day.slice(8, 10)) <= 20)
    return monthBefore(monthOf(day));
  return monthOf(day);
}

const PER_SALE: ReadonlySet<Place> = new Set([
  'refund',
  'commission',
  'kept',
  'delivery',
  'returnsFee',
  'discount',
  'extras',
  'price',
  'lowStock',
]);

const isPrincipal = (k: { type: string; line: string }): boolean =>
  (k.type === 'ItemPrice' && k.line === 'Principal') || /^(?:item-subtotal|amount)$/.test(k.line);

/** Goes over the ledger once per currency. Every line lands in exactly one of cells, pool, unknown or apart. */
export function byMonth(ledger: Ledger, currency: string, until = Infinity): Months {
  const saleDay = new Int32Array(ledger.orders.list.length).fill(-1);
  const mine = ledger.payouts.map((p) => p.currency === currency);
  const priceKind = ledger.kinds.map((k) => k.place === 'price');
  ledger.each((_, __, ___, ____, day, _____, order, payout, kind) => {
    if (!mine[payout] || !priceKind[kind] || order < 0 || day > until) return;
    const known = saleDay[order] as number;
    if (known < 0 || day < known) saleDay[order] = day;
  });
  // A refund says how much money went back, seldom how many units. The price of that sale tells.
  const asked = new Set<number>();
  const refundKind = ledger.kinds.map((k) => k.place === 'refund' && isPrincipal(k));
  ledger.each((_, __, ___, ____, day, _____, order, payout, kind) => {
    if (mine[payout] && refundKind[kind] && order >= 0 && day <= until) asked.add(order);
  });
  const sales = new Map<string, { units: number; cents: Cents; back: Cents; counted: number }>();
  if (asked.size > 0)
    ledger.each((_, cents, ____, sku, day, quantity, order, payout, kind) => {
      if (!mine[payout] || !priceKind[kind] || day > until || !asked.has(order)) return;
      const key = `${order}|${sku}`;
      const s = sales.get(key) ?? { units: 0, cents: 0, back: 0, counted: 0 };
      s.units += Math.max(1, quantity);
      s.cents += cents;
      sales.set(key, s);
    });
  const cells = new Map<string, Map<string, Cell>>();
  const pool = new Map<string, PoolItem>();
  const unknown = new Map<number, Unknown>();
  const apart: Partial<Record<Place, Cents>> = {};
  const sold = new Map<string, Map<number, number>>();
  const back = new Map<string, [number, number][]>();
  let orphans = 0;
  let last = 0;
  let first = Infinity;
  const monthText = new Map<string, string>();
  ledger.each((i, cents, place, skuAt, day, quantity, order, payout, kind) => {
    if (!mine[payout] || day > until) return;
    if (day > last) last = day;
    if (day < first) first = day;
    if (place === null) {
      const k = ledger.kinds[kind];
      const u = unknown.get(kind) ?? {
        transaction: k?.transaction ?? '',
        type: k?.type ?? '',
        line: k?.line ?? '',
        currency,
        cents: 0,
        lines: 0,
        example: i,
      };
      u.cents += cents;
      u.lines++;
      unknown.set(kind, u);
      return;
    }
    if (NOT_PROFIT.has(place)) {
      apart[place] = (apart[place] ?? 0) + cents;
      return;
    }
    const sale = order >= 0 && PER_SALE.has(place) ? (saleDay[order] as number) : -1;
    const memo = `${place}|${sale >= 0 ? sale : -1}|${sale >= 0 ? 0 : day}`;
    let month = monthText.get(memo);
    if (month === undefined)
      monthText.set(memo, (month = countsIn(place, day, sale >= 0 ? sale : null)));
    if (skuAt < 0) {
      const key = `${month}|${place}`;
      const p = pool.get(key) ?? { month, place, cents: 0, lines: 0 };
      p.cents += cents;
      p.lines++;
      pool.set(key, p);
      return;
    }
    const sku = ledger.skus.list[skuAt] as string;
    let row = cells.get(month);
    if (!row) cells.set(month, (row = new Map()));
    let cell = row.get(sku);
    if (!cell) row.set(sku, (cell = { sku, month, units: 0, returned: 0, by: {} }));
    cell.by[place] = (cell.by[place] ?? 0) + cents;
    const k = ledger.kinds[kind];
    if (place === 'price') {
      const n = Math.max(1, quantity);
      cell.units += n;
      const days = sold.get(sku) ?? new Map<number, number>();
      // An order that was shipped in parts counts on its first day, with its cost.
      const on = sale >= 0 ? sale : day;
      days.set(on, (days.get(on) ?? 0) + n);
      sold.set(sku, days);
    } else if (place === 'refund' && k && isPrincipal(k)) {
      const s = sales.get(`${order}|${skuAt}`);
      let n: number;
      if (s && s.cents > 0) {
        // Five dollars given back on a hundred is an apology, and nothing was returned.
        s.back -= cents;
        const all = Math.min(s.units, Math.max(0, Math.round((s.back / s.cents) * s.units)));
        n = Math.max(0, all - s.counted);
        s.counted += n;
      } else n = cents < 0 ? Math.max(1, quantity) : 0;
      if (n === 0) return;
      cell.returned += n;
      if (sale >= 0) {
        const list = back.get(sku) ?? [];
        for (let j = 0; j < n; j++) list.push([sale, day]);
        back.set(sku, list);
      } else orphans += n;
    }
  });
  return {
    currency,
    cells,
    pool: [...pool.values()],
    unknown: [...unknown.values()].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents)),
    apart,
    orphans,
    sales: { sold, back },
    firstDay: first === Infinity ? '' : dayText(first),
    lastDay: last === 0 ? '' : dayText(last),
  };
}

/** Every line is in one place and only one. Returns what is missing, which must be zero. */
export function unaccounted(ledger: Ledger, m: Months): Cents {
  let all = 0;
  const mine = ledger.payouts.map((p) => p.currency === m.currency);
  ledger.each((_, cents, __, ___, ____, _____, ______, payout) => {
    if (mine[payout]) all += cents;
  });
  let placed = 0;
  for (const row of m.cells.values())
    for (const c of row.values()) for (const p of PLACES) placed += c.by[p] ?? 0;
  for (const p of m.pool) placed += p.cents;
  for (const u of m.unknown) placed += u.cents;
  for (const p of PLACES) placed += m.apart[p] ?? 0;
  return all - placed;
}

/** The lines behind one cell, for walking from a figure down to the file. */
export function linesBehind(
  ledger: Ledger,
  m: Months,
  sku: string,
  month: string,
  place: Place,
): Line[] {
  const at = ledger.skus.find(sku);
  if (at < 0) return [];
  const saleDay = new Map<number, number>();
  const wanted: { i: number; order: number; day: number }[] = [];
  ledger.each((i, _, p, s, day, __, order) => {
    if (p === 'price' && order >= 0) {
      const known = saleDay.get(order);
      if (known === undefined || day < known) saleDay.set(order, day);
    }
    if (s === at && p === place) wanted.push({ i, order, day });
  });
  return wanted
    .filter(
      (w) =>
        countsIn(place, w.day, PER_SALE.has(place) ? (saleDay.get(w.order) ?? null) : null) ===
        month,
    )
    .map((w) => ledger.at(w.i))
    .filter((l) => l.payout.currency === m.currency);
}
