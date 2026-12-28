import type { Cents } from '../money.ts';
import { csvCell } from '../files/family.ts';
import { minorDigits } from './amazon.ts';
import { dayNumber, dayText, type Ledger, type Payout } from './ledger.ts';
import { monthAfter, monthOf } from './months.ts';
import type { Place } from './places.ts';

/** One balanced bookkeeping entry per payout and month. It records. It doesn't advise on tax. */
export type Account =
  | 'bank'
  | 'clearing'
  | 'sales'
  | 'refunds'
  | 'discounts'
  | 'commission'
  | 'delivery'
  | 'storage'
  | 'inbound'
  | 'adverts'
  | 'deals'
  | 'plan'
  | 'removal'
  | 'madeGood'
  | 'tax'
  | 'held'
  | 'transfers'
  | 'exchange'
  | 'notUnderstood';
const ACCOUNT: Readonly<Record<Place, Account>> = {
  price: 'sales',
  extras: 'sales',
  discount: 'discounts',
  refund: 'refunds',
  tax: 'tax',
  commission: 'commission',
  kept: 'commission',
  delivery: 'delivery',
  returnsFee: 'delivery',
  shelf: 'storage',
  oldStock: 'storage',
  lowStock: 'storage',
  inbound: 'inbound',
  adverts: 'adverts',
  deals: 'deals',
  plan: 'plan',
  removal: 'removal',
  madeGood: 'madeGood',
  held: 'held',
  moved: 'transfers',
  exchange: 'exchange',
};
export interface EntryLine {
  readonly account: Account;
  /** Exactly one of the two is above zero. */
  readonly debit: Cents;
  readonly credit: Cents;
}
export interface Entry {
  readonly payout: string;
  readonly currency: string;
  readonly day: string;
  readonly month: string;
  /** "sales": what the lines say, against clearing. "bank": the deposit, clearing it. */
  readonly what: 'sales' | 'bank';
  readonly lines: readonly EntryLine[];
}
const line = (account: Account, cents: Cents): EntryLine => ({
  account,
  debit: cents < 0 ? -cents : 0,
  credit: cents > 0 ? cents : 0,
});

/**
 * A payout that crosses the end of a month becomes two entries, each with the lines posted in its
 * month, so both months are right. The deposit is its own entry on its own day.
 */
export function entriesFor(ledger: Ledger, payout: Payout): Entry[] {
  const at = ledger.payouts.indexOf(payout);
  const by = new Map<string, Map<Account, Cents>>();
  const first = monthOf(payout.start || payout.deposit);
  const lastMonth = monthOf(payout.end || payout.deposit);
  ledger.each((_, cents, place, __, day, ___, ____, p) => {
    if (p !== at) return;
    // Lines from before the payout began belong to its first month, whose books are still open.
    let month = monthOf(dayText(day));
    if (month < first) month = first;
    if (month > lastMonth) month = lastMonth;
    const accounts = by.get(month) ?? new Map<Account, Cents>();
    const account = place === null ? 'notUnderstood' : ACCOUNT[place];
    accounts.set(account, (accounts.get(account) ?? 0) + cents);
    by.set(month, accounts);
  });
  const out: Entry[] = [];
  let all = 0;
  for (const [month, accounts] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const lines = [...accounts].filter(([, c]) => c !== 0).map(([a, c]) => line(a, c));
    const sum = [...accounts.values()].reduce((a, c) => a + c, 0);
    all += sum;
    if (sum !== 0) lines.push(line('clearing', -sum));
    if (lines.length === 0) continue;
    const end = dayText(dayNumber(`${monthAfter(month)}-01`) - 1);
    out.push({
      payout: payout.id,
      currency: payout.currency,
      day: month === lastMonth && payout.end < end ? payout.end : end,
      month,
      what: 'sales',
      lines,
    });
  }
  const paid = payout.stated ?? all;
  if (paid !== 0)
    out.push({
      payout: payout.id,
      currency: payout.currency,
      day: payout.deposit || payout.end,
      month: monthOf(payout.deposit || payout.end),
      what: 'bank',
      lines: [line('bank', -paid), line('clearing', paid)],
    });
  return out;
}
export const balanced = (e: Entry): boolean =>
  e.lines.reduce((a, l) => a + l.debit - l.credit, 0) === 0 &&
  e.lines.every((l) => l.debit === 0 || l.credit === 0);

export type AccountNames = Readonly<
  Record<Account, { readonly name: string; readonly code: string }>
>;
export const ACCOUNTS: AccountNames = {
  bank: { name: 'Bank', code: '1000' },
  clearing: { name: 'Amazon clearing', code: '1200' },
  sales: { name: 'Amazon sales', code: '4000' },
  refunds: { name: 'Amazon refunds', code: '4010' },
  discounts: { name: 'Amazon discounts', code: '4020' },
  madeGood: { name: 'Amazon reimbursements', code: '4030' },
  commission: { name: 'Amazon commission', code: '5100' },
  delivery: { name: 'Amazon delivery fees', code: '5110' },
  storage: { name: 'Amazon storage', code: '5120' },
  inbound: { name: 'Amazon inbound fees', code: '5130' },
  adverts: { name: 'Amazon advertising', code: '5200' },
  deals: { name: 'Amazon deals and coupons', code: '5210' },
  plan: { name: 'Amazon plan', code: '5220' },
  removal: { name: 'Amazon removals', code: '5230' },
  tax: { name: 'Sales tax through Amazon', code: '2200' },
  held: { name: 'Held by Amazon', code: '1210' },
  transfers: { name: 'Transfers with Amazon', code: '1220' },
  exchange: { name: 'Exchange differences', code: '5900' },
  notUnderstood: { name: 'Amazon, not understood yet', code: '9999' },
};
/** Text from a file never begins like a formula, and a number of a payout is only letters and digits. */
const cell = csvCell;
const plainId = (s: string) => s.replace(/[^\w.-]+/g, '-').slice(0, 60);
/** Yen have no cents, so 5000 stays 5000. */
const amount = (c: Cents, currency: string) => {
  const digits = minorDigits(currency);
  return (c / 10 ** digits).toFixed(digits);
};
const us = (day: string) => `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}`;

/** Journal lines for QuickBooks Online: debits and credits in their own columns. */
export function quickBooksFile(entries: readonly Entry[], names: AccountNames = ACCOUNTS): string {
  const rows = ['Journal No,Journal Date,Account Name,Debits,Credits,Description'];
  entries.forEach((e, i) => {
    for (const l of e.lines)
      rows.push(
        [
          `PT-${plainId(e.payout)}-${i + 1}`,
          us(e.day),
          cell(names[l.account].name),
          l.debit ? amount(l.debit, e.currency) : '',
          l.credit ? amount(l.credit, e.currency) : '',
          cell(`Amazon payout ${plainId(e.payout)}, ${e.month}, ${e.currency}`),
        ].join(','),
      );
  });
  return rows.join('\r\n') + '\r\n';
}
/** A manual journal for Xero: one amount column, credits negative. */
export function xeroFile(entries: readonly Entry[], names: AccountNames = ACCOUNTS): string {
  const rows = [
    '*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount,TrackingName1,TrackingOption1,TrackingName2,TrackingOption2',
  ];
  for (const e of entries)
    for (const l of e.lines)
      rows.push(
        [
          cell(`Amazon payout ${plainId(e.payout)}, ${e.month}, ${e.what}, ${e.currency}`),
          cell(e.day),
          cell(names[l.account].name),
          names[l.account].code,
          'Tax Exempt',
          amount(l.debit - l.credit, e.currency),
          '',
          '',
          '',
          '',
        ].join(','),
      );
  return rows.join('\r\n') + '\r\n';
}
