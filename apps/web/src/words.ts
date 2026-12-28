import type { Micros } from '@pennytold/fees';

const CENT = 10_000;
/** "$1,204.50", with a real minus. */
export const usd = (m: Micros): string => {
  const cents = Math.round(m / CENT);
  return `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
/** "$1,205", for months and years. */
export const whole = (m: Micros): string => {
  const d = Math.round(m / 1_000_000);
  return `${d < 0 ? '−' : ''}$${Math.abs(d).toLocaleString('en-US')}`;
};
/** "61 cents" or "$3.10", as one would say it. Always without a sign. */
export const say = (m: Micros): string => {
  const c = Math.abs(Math.round(m / CENT));
  return c < 100 ? `${c} cent${c === 1 ? '' : 's'}` : usd(Math.abs(m));
};
export const many = (n: number, one: string, more = `${one}s`): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
export const cents = (m: Micros): number => m / CENT;
/** At most two decimals and no empty ones: 0.75, 9.4, 13. */
export const short = (n: number): string => String(Number(n.toFixed(2)));
