/**
 * Two units, never mixed by accident:
 * - cents: whole minor units, as printed in a payout file. Sums of these are exact.
 * - micros: whole millionths, for shares of a bill and for amounts per sale.
 */
export type Cents = number;
export type Micros = number;

/** Halves go away from zero, as on an invoice. */
export function round(n: number): number {
  const r = n < 0 ? -Math.round(-n) : Math.round(n);
  return r === 0 ? 0 : r;
}
export const toCents = (m: Micros): Cents => round(m / 10_000);
export const toMicros = (c: Cents): Micros => c * 10_000;

/**
 * Splits a whole amount by weights so that the parts add up to it exactly.
 *
 * The rule for the odd penny: everyone gets the rounded-down share, and what is left goes one by
 * one to the largest remainders. On a tie the earlier one gets it. When all weights are zero there
 * is no fair share, and null comes back instead of an invented one.
 */
export function shareOut(total: number, weights: readonly number[]): number[] | null {
  if (!Number.isSafeInteger(total)) throw new RangeError(`Not a whole amount: ${total}`);
  let sum = 0;
  for (const w of weights) {
    if (!(w >= 0) || !Number.isFinite(w)) throw new RangeError(`Not a weight: ${w}`);
    sum += w;
  }
  if (sum <= 0) return total === 0 ? weights.map(() => 0) : null;
  const sign = total < 0 ? -1 : 1;
  const whole = Math.abs(total);
  const parts: number[] = [];
  const rest: { i: number; r: number }[] = [];
  let given = 0;
  weights.forEach((w, i) => {
    // Weights next to nothing would make the first way overflow.
    const exact = Number.isFinite(whole / sum) ? (whole / sum) * w : whole * (w / sum);
    const low = Math.min(whole - given, Math.floor(exact + 1e-9));
    parts.push(low);
    given += low;
    if (w > 0) rest.push({ i, r: exact - low });
  });
  rest.sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; given < whole; k = (k + 1) % rest.length) {
    const at = rest[k];
    if (!at) break;
    parts[at.i] = (parts[at.i] ?? 0) + 1;
    given++;
  }
  return parts.map((p) => (p === 0 ? 0 : p * sign));
}

/**
 * Rounds amounts to cents for a screen so that the printed parts add up to the printed total.
 * No part moves by more than a cent from its own rounding.
 */
export function showTogether(parts: readonly Micros[]): { parts: Cents[]; total: Cents } {
  const total = toCents(parts.reduce((a, b) => a + b, 0));
  const low = parts.map((p) => Math.floor(p / 10_000 + 1e-9));
  let left = total - low.reduce((a, b) => a + b, 0);
  const order = parts
    .map((p, i) => ({ i, r: p / 10_000 - (low[i] ?? 0) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i, r } of order) {
    if (left <= 0) break;
    if (r <= 1e-9) continue;
    low[i] = (low[i] ?? 0) + 1;
    left--;
  }
  return { parts: low.map((x) => (x === 0 ? 0 : x)), total };
}
