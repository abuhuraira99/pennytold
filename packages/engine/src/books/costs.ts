import type { Micros } from '../money.ts';
import { dayNumber } from './ledger.ts';
import { daysIn, type SalesDays } from './months.ts';

/** One delivery from the maker. The cost of a unit is what it took to get it onto the shelf. */
export interface Batch {
  readonly sku: string;
  /** First day it could be sold. */
  readonly day: string;
  /** Null when nobody wrote down how many came. Then the date alone decides. */
  readonly units: number | null;
  /** Micros of the shop's own currency, per unit. */
  readonly goods: Micros;
  readonly freight: Micros;
  readonly duty: Micros;
  readonly prep: Micros;
  /** What was paid, when it was another currency, with the rate of that day. */
  readonly paid?:
    | {
        readonly currency: string;
        readonly each: Micros;
        readonly rate: number;
        readonly on: string;
      }
    | undefined;
  /** True when somebody guessed it. */
  readonly guess?: boolean | undefined;
}
export const eachUnit = (b: Batch): Micros => b.goods + b.freight + b.duty + b.prep;

export interface CostOfSales {
  /** For all units whose cost is known. */
  readonly total: Micros;
  readonly known: number;
  /** Units sold for which no batch exists. Their cost is missing, and missing isn't zero. */
  readonly missing: number;
  readonly guessed: number;
  readonly uses: readonly { readonly batch: Batch; readonly units: number }[];
}

/**
 * The oldest units leave first. Returned units that can be sold again go back on the shelf, into the
 * batch that was being sold, so a new and dearer batch is started that much later.
 */
export function costOfSales(
  batches: readonly Batch[],
  sales: SalesDays,
  sku: string,
  month: string,
  until = Infinity,
  /** Share of the returned units that go back on the shelf. */
  again = 0,
): CostOfSales {
  const mine = batches
    .filter((b) => b.sku === sku)
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : eachUnit(a) - eachUnit(b)));
  const first = dayNumber(`${month}-01`);
  const last = Math.min(until, first + daysIn(month) - 1);
  const days = [...(sales.sold.get(sku) ?? [])]
    .filter(([d]) => d <= last)
    .sort((a, b) => a[0] - b[0]);
  const uses = new Map<Batch, number>();
  const missing = 0;
  if (mine.length === 0)
    return {
      total: 0,
      known: 0,
      missing: days.reduce((a, [d, n]) => (d >= first ? a + n : a), 0),
      guessed: 0,
      uses: [],
    };
  const counted = mine.every((b) => b.units !== null);
  const left = mine.map((b) => b.units ?? Infinity);
  const from = mine.map((b) => dayNumber(b.day));
  const returns = (sales.back.get(sku) ?? [])
    .map(([, on]) => on)
    .filter((d) => d <= last)
    .sort((a, b) => a - b);
  let came = 0;
  let put = 0;
  let current = 0;
  for (const [day, n] of days) {
    let need = n;
    while (came < returns.length && (returns[came] as number) < day) came++;
    const whole = Math.floor(came * again);
    if (counted && whole > put) {
      left[current] = (left[current] ?? 0) + whole - put;
      put = whole;
    }
    const take = (i: number, k: number) => {
      if (day >= first) uses.set(mine[i] as Batch, (uses.get(mine[i] as Batch) ?? 0) + k);
      need -= k;
    };
    if (counted) {
      for (let i = 0; i < mine.length && need > 0; i++) {
        const have = left[i] ?? 0;
        if (have <= 0 || (from[i] ?? 0) > day) continue;
        const k = Math.min(have, need);
        left[i] = have - k;
        current = i;
        take(i, k);
      }
    }
    if (need > 0) {
      // More sold than was written down, or no counts at all: the newest batch by date.
      let i = -1;
      for (let j = 0; j < mine.length; j++) if ((from[j] ?? 0) <= day) i = j;
      if (i < 0) i = 0;
      take(i, need);
    }
  }
  let total = 0;
  let known = 0;
  let guessed = 0;
  const list = [...uses].map(([batch, units]) => ({ batch, units }));
  for (const { batch, units } of list) {
    total += eachUnit(batch) * units;
    known += units;
    if (batch.guess) guessed += units;
  }
  return { total, known, missing, guessed, uses: list };
}
