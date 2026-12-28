import type { Micros } from '../money.ts';
import type { Range } from './decide.ts';
import type { Result } from './results.ts';

/** How far off a whole shop may be, chosen on invented businesses with a known truth. */
const OFF = {
  /** Returns still to come: the pace of the whole shop's returns may be wrong, for all at once. */
  returns: 0.4,
  /** A bill that hasn't come. */
  bill: 0.35,
  /** Bills cut to the sales in the files, while others are still held back. */
  part: 0.09,
  /** Cents nobody can trace: which delivery a returned unit went back to, rounding of invoices. */
  dust: 0.007,
} as const;

/**
 * All products of a month together. How a bill is split doesn't matter here, because all of it is
 * paid either way. What stays open are the guesses: returns to come, goods that can be sold again,
 * sales that are held back and bills that haven't arrived.
 */
export function together(
  list: readonly Result[],
): Range & { readonly products: number; readonly without: number } {
  const known = list.filter((r) => r.left !== null);
  const best = known.reduce((a, r) => a + (r.left?.best ?? 0), 0);
  let chance = 0;
  let toCome = 0;
  let resold = 0;
  let bills = 0;
  let part = 0;
  for (const r of known) {
    toCome += Math.abs(r.toCome);
    for (const x of r.reasons) {
      // Late returns of different products come by themselves, so their errors partly cancel.
      if (x.id === 'toCome') chance += (x.swing / 2) ** 2;
      // Whether goods can be sold again is one question for the whole shop, so it doesn't cancel.
      if (x.id === 'resold') resold += x.swing / 2;
    }
    for (const s of r.shares) {
      if (s.bill.expected) bills += s.best;
      if (s.bill.whole !== undefined) part += s.best;
    }
  }
  const spread: Micros = Math.round(
    Math.hypot(
      1.3 * Math.sqrt(chance),
      OFF.returns * toCome,
      resold,
      OFF.bill * bills,
      OFF.part * part,
      OFF.dust * salesOf(known),
    ),
  );
  return {
    best,
    low: best - spread,
    high: best + spread,
    products: known.length,
    without: list.length - known.length,
  };
}

/** What customers paid for the goods whose result is known, without tax and shipping. */
export const salesOf = (list: readonly Result[]): Micros =>
  list.reduce((a, r) => a + (r.left ? (r.printed.price ?? 0) : 0), 0);

/** The month to show first: the last one that is over and has all its sales in the files. */
export function shownFirst(
  months: readonly { readonly month: string; readonly held: number }[],
  today: string,
): string {
  const over = months.filter((m) => m.month < today.slice(0, 7));
  return (over.filter((m) => m.held === 0).at(-1) ?? over.at(-1) ?? months.at(-1))?.month ?? '';
}
