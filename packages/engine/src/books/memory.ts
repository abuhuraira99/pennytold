import type { Cents, Micros } from '../money.ts';
import type { Result } from './results.ts';

/**
 * What a month looked like on the day somebody saw it. When the figure is different later, the
 * difference is explained piece by piece, and the pieces add up to it. Each bill is a piece of its
 * own: a dearer one and a cheaper one must not hide each other.
 */
export interface Snapshot {
  readonly month: string;
  readonly takenOn: string;
  readonly profit: Cents;
  /** By piece: "sales", "refunds", "commission", "delivery", "otherFees", "goods", "expected", or "bill:" and its id. */
  readonly parts: Readonly<Record<string, Cents>>;
  /** What the bills are called. */
  readonly names: Readonly<Record<string, string>>;
  readonly returned: number;
  readonly units: number;
  readonly withoutCost: readonly string[];
}

export function snapshot(list: readonly Result[], month: string, takenOn: string): Snapshot {
  const known = list.filter((r) => r.left !== null);
  const c = (f: (r: Result) => Micros): Cents =>
    Math.round(known.reduce((a, r) => a + f(r), 0) / 10_000);
  const p = (r: Result, ...k: (keyof Result['printed'])[]) =>
    k.reduce((a, x) => a + (r.printed[x] ?? 0), 0);
  const all = (r: Result) =>
    Object.values(r.printed).reduce((a: number, b) => a + (b ?? 0), 0) + r.goodsBack;
  const sales = (r: Result) => p(r, 'price', 'extras', 'discount');
  // What a refund gives back and takes belongs to the refund, not to the fees.
  const refunds = (r: Result) => p(r, 'refund', 'kept', 'returnsFee') + r.goodsBack;
  const parts: Record<string, Cents> = {
    sales: c(sales),
    refunds: c(refunds),
    commission: c((r) => p(r, 'commission')),
    delivery: c((r) => p(r, 'delivery')),
    otherFees: c((r) => all(r) - sales(r) - refunds(r) - p(r, 'commission', 'delivery')),
    goods: -c((r) => r.goods ?? 0),
    expected: -c((r) => r.toCome),
  };
  const names: Record<string, string> = {};
  for (const r of known)
    for (const s of r.shares) {
      // Adverts a report names and those for the whole shop are one thing to an owner.
      const id = s.bill.id === 'advertsRest' ? 'adverts' : s.bill.id;
      names[`bill:${id}`] = id === 'adverts' ? 'Adverts' : s.bill.name;
    }
  for (const id of Object.keys(names))
    parts[id] = -c((r) =>
      r.shares.reduce(
        (a, s) =>
          a + (`bill:${s.bill.id === 'advertsRest' ? 'adverts' : s.bill.id}` === id ? s.best : 0),
        0,
      ),
    );
  // The parts are rounded one by one. The odd cent goes to the largest, so that the sum is the
  // profit every other page shows.
  const profit = c((r) => r.left?.best ?? 0);
  const keys = Object.keys(parts);
  const off = profit - keys.reduce((a, k) => a + (parts[k] ?? 0), 0);
  if (off !== 0) {
    const largest = keys.reduce((a, k) =>
      Math.abs(parts[k] ?? 0) > Math.abs(parts[a] ?? 0) ? k : a,
    );
    parts[largest] = (parts[largest] ?? 0) + off;
  }
  return {
    month,
    takenOn,
    parts,
    names,
    profit,
    returned: known.reduce((a, r) => a + r.returns.arrived, 0),
    units: known.reduce((a, r) => a + r.units, 0),
    withoutCost: list.filter((r) => r.left === null).map((r) => r.sku),
  };
}

export interface MonthPiece {
  readonly part: string;
  /** What a bill is called. Empty for everything else. */
  readonly name: string;
  readonly cents: Cents;
  readonly before: Cents;
  readonly now: Cents;
}
export interface Moved {
  readonly by: Cents;
  /** Largest first. Together they are `by`. */
  readonly pieces: readonly MonthPiece[];
  readonly refundsArrived: number;
  readonly costsAdded: readonly string[];
}
export function whatMoved(before: Snapshot, now: Snapshot): Moved {
  const names = { ...before.names, ...now.names };
  const pieces = [...new Set([...Object.keys(before.parts), ...Object.keys(now.parts)])]
    .map((part) => {
      const [a, b] = [before.parts[part] ?? 0, now.parts[part] ?? 0];
      return { part, name: names[part] ?? '', cents: b - a, before: a, now: b };
    })
    .filter((p) => p.cents !== 0)
    .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  return {
    by: now.profit - before.profit,
    pieces,
    refundsArrived: now.returned - before.returned,
    costsAdded: before.withoutCost.filter((s) => !now.withoutCost.includes(s)),
  };
}

const WORDS: Readonly<Record<string, readonly [better: string, worse: string]>> = {
  sales: ['Customers paid more', 'Customers paid less'],
  refunds: ['Refunds took less', 'Refunds took more'],
  commission: ['Less commission for Amazon', 'More commission for Amazon'],
  delivery: ['Amazon’s delivery fees were lower', 'Amazon’s delivery fees were higher'],
  otherFees: ['Other Amazon fees were lower', 'Other Amazon fees were higher'],
  goods: ['The goods cost less', 'The goods cost more'],
  expected: ['Fewer returns are still expected', 'More returns are still expected'],
};
/** One piece in words. A bill keeps its name. */
export const pieceWords = (p: Pick<MonthPiece, 'part' | 'name' | 'cents'>): string =>
  WORDS[p.part]?.[p.cents > 0 ? 0 : 1] ?? `${p.name} cost ${p.cents > 0 ? 'less' : 'more'}`;

/** Why did we make less than last month? The same pieces, between two months. */
export function whyDifferent(last: Snapshot, now: Snapshot): Moved & { readonly soldFewer: Cents } {
  const m = whatMoved(last, now);
  // How much of it comes from selling more or fewer, if every sale had left the same as before.
  const each = last.units > 0 ? last.profit / last.units : 0;
  return { ...m, soldFewer: Math.round((now.units - last.units) * each) };
}
