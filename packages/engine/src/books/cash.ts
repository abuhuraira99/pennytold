import type { Cents, Micros } from '../money.ts';
import { dayNumber, dayText, type Ledger } from './ledger.ts';
import { daysIn, monthOf } from './months.ts';
import type { Result } from './results.ts';

/**
 * "I made nine thousand, so where is it?" Profit and money in the bank differ because of time.
 * This follows the difference to the last cent, and what it can't explain it says.
 */
export interface Bought {
  /** Money paid to makers, shippers and customs in the month. */
  readonly stock: Cents;
  /** Money paid for shared bills in the month, whichever month they belong to. */
  readonly bills: Cents;
}
export interface Step {
  readonly id:
    | 'stock'
    | 'held'
    | 'reserve'
    | 'lateRefunds'
    | 'billsLater'
    | 'tax'
    | 'notUnderstood'
    | 'goodsBack'
    | 'costMissing'
    | 'mismatch'
    | 'rounding';
  readonly cents: Cents;
}
export interface Where {
  readonly profit: Cents;
  /** What reached the bank less what was paid out of it. */
  readonly bank: Cents;
  readonly deposits: Cents;
  readonly paidStock: Cents;
  readonly paidBills: Cents;
  readonly steps: readonly Step[];
}

/** The payouts that reached the bank in a month, each on its deposit day. */
export function deposits(ledger: Ledger, month: string, currency: string): Cents {
  return ledger.payouts
    .filter((p) => p.currency === currency && monthOf(p.deposit) === month)
    .reduce((a, p) => a + (p.stated ?? p.sum), 0);
}

export function whereIsIt(
  ledger: Ledger,
  list: readonly Result[],
  month: string,
  currency: string,
  paid: Bought,
): Where {
  const first = dayNumber(`${month}-01`);
  const last = first + daysIn(month) - 1;
  const sum = (rows: readonly Result[], f: (r: Result) => Micros): Micros =>
    rows.reduce((a, r) => a + f(r), 0);
  const cents = (m: Micros): Cents => Math.round(m / 10_000);
  const known = list.filter((r) => r.left !== null);
  const without = list.filter((r) => r.left === null);
  const profit = cents(sum(known, (r) => r.left?.best ?? 0));
  const inBank = deposits(ledger, month, currency);
  const allPrinted = (r: Result) =>
    Object.values(r.printed).reduce((a: number, b) => a + (b ?? 0), 0);
  const allShares = (r: Result) => r.shares.reduce((a, s) => a + s.best, 0);
  // Lines of this month's sales, as the results count them, for every product.
  const printed = cents(sum(list, allPrinted));
  const goods = cents(sum(known, (r) => r.goods ?? 0));
  const goodsBack = cents(sum(known, (r) => r.goodsBack));
  const toCome = cents(sum(list, (r) => r.toCome));
  const part = (own: boolean) =>
    cents(
      sum(list, (r) =>
        r.shares.reduce((a, s) => a + (Boolean(s.bill.fromPayout) === own ? 0 : s.best), 0),
      ),
    );
  const billedByAmazon = part(false);
  const ownBills = part(true);
  // Products without a cost are in the payouts and not in the profit.
  const unpriced = cents(sum(without, (r) => allPrinted(r) - allShares(r) - r.toCome));
  // Every line that was posted in the month, against every line that was paid out in it.
  let tax = 0;
  let reserve = 0;
  let unknown = 0;
  let paidLines = 0;
  ledger.each((_, amount, place, __, ___, ____, _____, payout) => {
    const p = ledger.payouts[payout];
    if (!p || p.currency !== currency || monthOf(p.deposit) !== month) return;
    paidLines += amount;
    if (place === 'tax') tax += amount;
    else if (place === 'held' || place === 'moved') reserve += amount;
    else if (place === null) unknown += amount;
  });
  void last;
  const profitLinesPaid = paidLines - tax - reserve - unknown;
  const bank = inBank - paid.stock - paid.bills;
  const steps: Step[] = [
    // Bought but not sold yet. Negative when more was sold than bought.
    { id: 'stock', cents: paid.stock - goods },
    { id: 'goodsBack', cents: goodsBack },
    // Sold this month and paid out later, less what was sold before and paid out now.
    { id: 'held', cents: printed - billedByAmazon - profitLinesPaid },
    { id: 'reserve', cents: -reserve },
    { id: 'tax', cents: -tax },
    { id: 'notUnderstood', cents: -unknown },
    // Refunds that will still come are already taken off the profit, but the money hasn't left yet.
    { id: 'lateRefunds', cents: -toCome },
    { id: 'billsLater', cents: paid.bills - ownBills },
    { id: 'costMissing', cents: -unpriced },
  ];
  // A payout that doesn't add up is its own piece, and never called rounding.
  const mismatch = inBank - paidLines;
  if (mismatch !== 0) steps.push({ id: 'mismatch', cents: -mismatch });
  const explained = bank + steps.reduce((a, s) => a + s.cents, 0);
  if (explained !== profit) steps.push({ id: 'rounding', cents: profit - explained });
  return {
    profit,
    bank,
    deposits: inBank,
    paidStock: paid.stock,
    paidBills: paid.bills,
    steps: steps.filter((s) => s.cents !== 0),
  };
}

export interface Arrival {
  readonly cents: Cents;
  /** The first and last day on which it should reach the bank. */
  readonly from: string;
  readonly to: string;
}
/**
 * When held money should arrive. Amazon lets go of a sale seven days after delivery and pays every
 * two weeks. Delivery takes one to six days, and the bank up to five more.
 */
export function arrivals(
  sold: readonly { day: string; cents: Cents }[],
  lastPayoutEnd: string,
  every = 14,
): Arrival[] {
  const out = new Map<string, Arrival>();
  const base = dayNumber(lastPayoutEnd);
  const next = (d: number) => base + Math.max(1, Math.ceil((d - base) / every)) * every;
  for (const s of sold) {
    const d = dayNumber(s.day);
    const from = next(d + 1 + 7) + 1;
    const to = next(d + 6 + 7) + 5;
    const key = `${from}|${to}`;
    const a = out.get(key);
    out.set(key, { cents: (a?.cents ?? 0) + s.cents, from: dayText(from), to: dayText(to) });
  }
  return [...out.values()].sort((a, b) => (a.from < b.from ? -1 : 1));
}
