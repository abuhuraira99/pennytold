import { dayNumber } from './ledger.ts';
import { daysIn, monthAfter, monthBefore, type Months } from './months.ts';

/**
 * What is still coming. Refunds arrive for weeks after a sale, so a month that has just ended looks
 * better than it was. How late they usually are is learned from the shop's own past.
 */

/** Share of the refunds that have arrived after so many days. Index = days since the sale. */
export interface Delay {
  readonly arrived: readonly number[];
  /** How many refunds it was learned from. */
  readonly from: number;
}
const LONGEST = 120;

/** A usual shape for a shop without a past: half of all refunds within three weeks. */
function usualDelay(): number[] {
  const f = Array.from({ length: LONGEST + 1 }, (_, d) => 1 / (1 + (21 / Math.max(d, 0.5)) ** 2.6));
  const end = f[LONGEST] ?? 1;
  return f.map((x) => x / end);
}

/**
 * The delay, corrected for the fact that recent sales can't have old refunds yet (the reverse
 * hazard estimate). A few invented refunds of the usual shape steady it while there are few real ones.
 */
export function learnDelay(
  back: readonly (readonly [number, number])[],
  today: number,
  steady = 12,
): Delay {
  const usual = usualDelay();
  const at = new Array<number>(LONGEST + 1).fill(0);
  const seen: { delay: number; limit: number }[] = [];
  for (const [sold, returned] of back) {
    const delay = Math.min(LONGEST, Math.max(0, returned - sold));
    const limit = Math.min(LONGEST, today - sold);
    if (limit < delay) continue;
    seen.push({ delay, limit });
    at[delay] = (at[delay] ?? 0) + 1;
  }
  // For each delay d: refunds with exactly d days, out of those with at most d days that could have had d.
  const arrived = new Array<number>(LONGEST + 1).fill(1);
  const atMost = new Array<number>(LONGEST + 2).fill(0);
  for (const { delay, limit } of seen)
    for (let d = delay; d <= limit; d++) atMost[d] = (atMost[d] ?? 0) + 1;
  for (let d = LONGEST; d > 0; d--) {
    const before = usual[d - 1] ?? 0;
    const upTo = usual[d] ?? 1;
    const invented = steady * upTo;
    const events = (at[d] ?? 0) + steady * (upTo - before);
    const out = (atMost[d] ?? 0) + invented;
    const hazard = out > 0 ? Math.min(1, events / out) : 0;
    arrived[d - 1] = (arrived[d] ?? 1) * (1 - hazard);
  }
  return { arrived, from: seen.length };
}
export const arrivedBy = (d: Delay, days: number): number =>
  days < 0 ? 0 : (d.arrived[Math.min(LONGEST, days)] ?? 1);

export interface ReturnsForecast {
  /** Refunds of this month's sales that have arrived. */
  readonly arrived: number;
  /** The best estimate of those still to come. */
  readonly toCome: number;
  /** For drawing possible futures: the rate has a gamma shape with these two numbers. */
  readonly shape: number;
  readonly exposureLeft: number;
  readonly scale: number;
  /** The share of sales that will have come back in the end. */
  readonly rate: number;
}

/**
 * The returns of one product and month. A product with little history leans on the rate of the
 * whole shop: `lean` is how many sales of evidence that prior is worth.
 */
export function forecastReturns(
  m: Months,
  sku: string,
  month: string,
  today: number,
  delay: Delay,
  shopRate: number,
  lean = 60,
): ReturnsForecast {
  const first = dayNumber(`${month}-01`);
  const last = first + daysIn(month) - 1;
  let sold = 0;
  let exposure = 0;
  let near = 0;
  let nearExposure = 0;
  for (const [day, n] of m.sales.sold.get(sku) ?? []) {
    if (day > today) continue;
    const f = arrivedBy(delay, today - day);
    if (day >= first && day <= last) {
      sold += n;
      exposure += n * f;
    } else if (day < first && day >= first - 60) {
      // The two months before say something too, but less, because products change.
      nearExposure += n * f * 0.35;
    }
  }
  let arrived = 0;
  for (const [day, on] of m.sales.back.get(sku) ?? []) {
    if (on > today) continue;
    if (day >= first && day <= last) arrived++;
    else if (day < first && day >= first - 60) near += 0.35;
  }
  const shape = arrived + near + shopRate * lean + 0.25;
  const scale = exposure + nearExposure + lean;
  const rate = shape / scale;
  const exposureLeft = Math.max(0, sold - exposure);
  return {
    arrived,
    toCome: rate * exposureLeft,
    shape,
    exposureLeft,
    scale,
    rate: sold > 0 ? (arrived + rate * exposureLeft) / sold : rate,
  };
}

export function shopRate(m: Months, today: number, delay: Delay): number {
  let back = 0;
  let exposure = 0;
  for (const days of m.sales.sold.values())
    for (const [day, n] of days) if (day <= today) exposure += n * arrivedBy(delay, today - day);
  for (const list of m.sales.back.values()) for (const [, on] of list) if (on <= today) back++;
  return exposure > 20 ? Math.min(0.6, (back + 1) / (exposure + 20)) : 0.06;
}

/** Bills that arrive in the month after. Until they are here, last month's is the best guess. */
export function billMissing(
  m: Months,
  month: string,
  place: 'shelf' | 'adverts' | 'plan',
  today: number,
): { likely: number } | null {
  const has = m.pool.some((p) => p.month === month && p.place === place);
  if (has) return null;
  const before = m.pool.filter(
    (p) =>
      p.place === place &&
      (p.month === monthBefore(month) || p.month === monthBefore(monthBefore(month))),
  );
  if (before.length === 0) return null;
  // Forty days after the month a bill that never came isn't coming any more.
  if (today > dayNumber(`${monthAfter(month)}-01`) + 40) return null;
  return { likely: Math.round(before.reduce((a, p) => a + p.cents, 0) / before.length) };
}
