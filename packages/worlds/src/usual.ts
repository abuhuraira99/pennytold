import type { Business, History } from './business.ts';
import { dayAfter, trulyLeft } from './business.ts';

/**
 * The usual way, given an honest chance: every line that has arrived by the last day of the month,
 * the product cost that was typed in once, and shared bills split by sales value.
 */
export interface Usual {
  readonly sku: string;
  readonly units: number;
  readonly revenue: number;
  readonly fees: number;
  readonly cost: number;
  readonly ads: number;
  readonly shared: number;
  /** What the dashboard calls profit, in cents. */
  readonly profit: number;
}
export function usualWay(h: History, from: number, to: number): Usual[] {
  const b = h.business;
  const months = new Set<string>();
  for (let d = from; d < to; d++) months.add(dayAfter(b.start, d).slice(0, 7));
  const rows = b.products.map((p) => {
    let units = 0,
      revenue = 0,
      fees = 0,
      refunds = 0,
      back = 0;
    for (const e of h.events) {
      if (e.sku !== p.sku || e.day < from || e.day >= to) continue;
      if (e.kind === 'sale') {
        units++;
        revenue += e.price;
        fees += e.commission + e.closing + e.delivery;
      } else {
        refunds += e.price;
        fees += e.admin + e.processing - e.commissionBack;
        if (e.resold) back++;
      }
    }
    const first = p.batches[0];
    const typed = first ? first.goods + first.duty : 0;
    let ads = 0;
    for (const m of months) ads += h.ads.get(m)?.get(p.sku) ?? 0;
    return {
      sku: p.sku,
      units,
      revenue: revenue - refunds,
      fees,
      cost: typed * (units - back),
      ads,
    };
  });
  let shared = 0;
  for (const m of months) {
    for (const v of h.shelf.get(m)?.values() ?? []) shared += v;
    for (const x of b.bills) shared += x.cents;
  }
  // Freight comes as one invoice for the units that arrived. Most sheets spread it by value too.
  for (const p of b.products) {
    const feet = (p.good.sides[0] * p.good.sides[1] * p.good.sides[2]) / 1728;
    shared += feet * b.freightPerFoot * (rows.find((r) => r.sku === p.sku)?.units ?? 0);
  }
  const all = rows.reduce((a, r) => a + r.revenue, 0);
  return rows.map((r) => {
    const part = all > 0 ? (shared * r.revenue) / all : 0;
    return { ...r, shared: part, profit: r.revenue - r.fees - r.cost - r.ads - part };
  });
}

/** What the sales between two days really left for one product, every late cost included, in cents. */
export function truthBetween(
  h: History,
  sku: string,
  from: number,
  to: number,
): { units: number; left: number } {
  const months = new Set<string>();
  for (let d = from; d < to; d++) months.add(dayAfter(h.business.start, d).slice(0, 7));
  let units = 0;
  let left = 0;
  for (const m of months) {
    const t = h.truth.get(m)?.get(sku);
    if (!t) continue;
    units += t.units;
    left += trulyLeft(t);
  }
  return { units, left };
}

/** What the owner has in hand from a stretch of days, with bills that shrink only when their cause does. */
export function inHand(b: Business, full: History, h: History, from: number, to: number): number {
  let sum = 0;
  const months = new Set<string>();
  for (let d = from; d < to; d++) months.add(dayAfter(b.start, d).slice(0, 7));
  for (const m of months) {
    for (const t of h.truth.get(m)?.values() ?? [])
      sum += trulyLeft(t) + Object.values(t.shared).reduce((a, x) => a + x, 0);
    for (const bill of b.bills) {
      if (bill.stays) {
        sum -= bill.cents;
        continue;
      }
      // Without a product its part of the bill goes away.
      const kept = [...(h.truth.get(m)?.entries() ?? [])]
        .filter(([, t]) => t.units > 0)
        .map(([s]) => s);
      const parts = full.truth.get(m);
      for (const s of kept) sum -= parts?.get(s)?.shared[bill.name] ?? 0;
    }
  }
  return sum;
}
