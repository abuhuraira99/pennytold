import type { Micros } from '../money.ts';
import type { Range } from './decide.ts';
import type { Result } from './results.ts';

/**
 * All products of a month together. How a bill is split doesn't matter here, because all of it is
 * paid either way. What stays open are the guesses: returns to come, goods that can be sold again
 * and bills that haven't arrived.
 */
export function together(
  list: readonly Result[],
): Range & { readonly products: number; readonly without: number } {
  const known = list.filter((r) => r.left !== null);
  const best = known.reduce((a, r) => a + (r.left?.best ?? 0), 0);
  let returns = 0;
  let resold = 0;
  let bills = 0;
  for (const r of known) {
    for (const x of r.reasons) {
      // Late returns of different products come by themselves, so their errors partly cancel.
      if (x.id === 'toCome') returns += (x.swing / 2) ** 2;
      // Whether goods can be sold again is one question for the whole shop, so it doesn't cancel.
      if (x.id === 'resold') resold += x.swing / 2;
    }
    for (const s of r.shares) if (s.bill.expected) bills += s.best * 0.3;
  }
  const spread: Micros = Math.round(Math.sqrt(returns * 1.65 ** 2 + resold ** 2 + bills ** 2));
  return {
    best,
    low: best - spread,
    high: best + spread,
    products: known.length,
    without: list.length - known.length,
  };
}
