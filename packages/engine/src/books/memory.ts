import type { Cents, Micros } from '../money.ts';
import type { Result } from './results.ts';

/**
 * What a month looked like on the day somebody saw it. When the figure is different later, the
 * difference is explained piece by piece, and the pieces add up to it.
 */
export interface Snapshot {
  readonly month: string;
  readonly takenOn: string;
  readonly profit: Cents;
  readonly parts: Readonly<Record<MonthPart, Cents>>;
  readonly returned: number;
  readonly units: number;
  readonly withoutCost: readonly string[];
}
export const PARTS = ['sales', 'refunds', 'charges', 'goods', 'bills', 'expected'] as const;
export type MonthPart = (typeof PARTS)[number];

export function snapshot(list: readonly Result[], month: string, takenOn: string): Snapshot {
  const known = list.filter((r) => r.left !== null);
  const c = (f: (r: Result) => Micros): Cents =>
    Math.round(known.reduce((a, r) => a + f(r), 0) / 10_000);
  const price = (r: Result) =>
    (r.printed.price ?? 0) + (r.printed.extras ?? 0) + (r.printed.discount ?? 0);
  // What a refund gives back and takes belongs to the refund, not to the fees.
  const refund = (r: Result) =>
    (r.printed.refund ?? 0) + (r.printed.kept ?? 0) + (r.printed.returnsFee ?? 0) + r.goodsBack;
  const all = (r: Result) =>
    Object.values(r.printed).reduce((a: number, b) => a + (b ?? 0), 0) + r.goodsBack;
  const parts: Record<MonthPart, Cents> = {
    sales: c(price),
    refunds: c(refund),
    charges: c((r) => all(r) - price(r) - refund(r)),
    goods: -c((r) => r.goods ?? 0),
    bills: -c((r) => r.shares.reduce((a, s) => a + s.best, 0)),
    expected: -c((r) => r.toCome),
  };
  // The parts are rounded one by one. The odd cent goes to the largest, so that the sum is the
  // profit every other page shows.
  const profit = c((r) => r.left?.best ?? 0);
  const off = profit - PARTS.reduce((a, p) => a + parts[p], 0);
  if (off !== 0) {
    const largest = PARTS.reduce((a, p) => (Math.abs(parts[p]) > Math.abs(parts[a]) ? p : a));
    parts[largest] += off;
  }
  return {
    month,
    takenOn,
    parts,
    profit,
    returned: known.reduce((a, r) => a + r.returns.arrived, 0),
    units: known.reduce((a, r) => a + r.units, 0),
    withoutCost: list.filter((r) => r.left === null).map((r) => r.sku),
  };
}

export interface Moved {
  readonly by: Cents;
  /** Largest first. Together they are `by`. */
  readonly pieces: readonly { readonly part: MonthPart; readonly cents: Cents }[];
  readonly refundsArrived: number;
  readonly costsAdded: readonly string[];
}
export function whatMoved(before: Snapshot, now: Snapshot): Moved {
  const pieces = PARTS.map((part) => ({ part, cents: now.parts[part] - before.parts[part] }))
    .filter((p) => p.cents !== 0)
    .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  return {
    by: now.profit - before.profit,
    pieces,
    refundsArrived: now.returned - before.returned,
    costsAdded: before.withoutCost.filter((s) => !now.withoutCost.includes(s)),
  };
}

/** Why did we make less than last month? The same pieces, between two months. */
export function whyDifferent(last: Snapshot, now: Snapshot): Moved & { readonly soldFewer: Cents } {
  const m = whatMoved(last, now);
  // How much of it comes from selling more or fewer, if every sale had left the same as before.
  const each = last.units > 0 ? last.profit / last.units : 0;
  return { ...m, soldFewer: Math.round((now.units - last.units) * each) };
}
