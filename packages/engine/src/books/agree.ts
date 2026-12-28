import type { Cents, Micros } from '../money.ts';
import type { Result } from './results.ts';

/**
 * What agency and client agreed counts as profit, for a fee that is a share of it. Each version has
 * a first month, and an old month always keeps the version it was calculated with.
 */
export interface Terms {
  readonly version: number;
  /** First month it is for, as 2026-10. */
  readonly from: string;
  readonly agreedOn: string;
  /** The names of the two people who agreed. */
  readonly agency: string;
  readonly client: string;
  /** Percent of the profit, for example "10". */
  readonly percent: string;
  readonly goods: boolean;
  /** Shared bills by their id. Only these are taken off. */
  readonly bills: readonly string[];
  /** Take returns off that haven't arrived yet, or wait until they do. */
  readonly expectedReturns: boolean;
  /** Products without a cost count as not agreed yet, and are listed. Otherwise the fee waits. */
  readonly withoutCost: 'wait' | 'leaveOut';
  /** A loss of one month lowers the profit of the next ones. */
  readonly carryLoss: boolean;
  /** Cents. No fee below it. Null when there is none. */
  readonly leastProfit: number | null;
}
export function termsFor(
  all: readonly Terms[],
  month: string,
  billed: Readonly<Record<string, Billed>> = {},
): Terms | null {
  const sent = billed[month]?.version;
  const kept = sent === undefined ? undefined : all.find((t) => t.version === sent);
  if (kept) return kept;
  return (
    [...all]
      .filter((t) => t.from <= month)
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.version - b.version))
      .at(-1) ?? null
  );
}
/** Two people sign the same text, so the same terms always give the same words. */
export function sentences(t: Terms, billName: (id: string) => string): string[] {
  const list = t.bills.map(billName);
  const said =
    list.length === 0
      ? ''
      : list.length === 1
        ? list[0]
        : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
  return [
    `From ${t.from} on, ${t.agency} is paid ${t.percent}% of the profit of ${t.client}.`,
    'Profit starts with what customers paid, without tax, less refunds and everything Amazon charged for those sales.',
    t.goods
      ? 'What the goods cost is taken off, the oldest delivery first. Returned goods that can be sold again are added back at that cost. How many those are is estimated while no returns report says it.'
      : 'What the goods cost is not taken off.',
    said
      ? `These shared bills are taken off as well: ${said}. Any other bill isn’t.`
      : 'No shared bills are taken off.',
    t.expectedReturns
      ? 'Returns that will probably still come are taken off now and corrected when they arrive.'
      : 'Only returns that have arrived are taken off. Later ones are settled in a later fee.',
    'When a month changes after its fee was sent, the difference is added to or taken off the next fee.',
    t.withoutCost === 'wait'
      ? 'While a product has no cost or a payout is missing, the fee waits.'
      : 'A product without a cost is left out and listed. While a payout is missing, the fee waits.',
    t.carryLoss
      ? 'A month with a loss lowers the profit of the months after it.'
      : 'A month with a loss brings no fee and changes no other month.',
    ...(t.leastProfit !== null
      ? [
          `There is no fee for a month with less than $${(t.leastProfit / 100).toFixed(2)} of profit.`,
        ]
      : []),
  ];
}
export interface FeeStep {
  readonly id:
    | 'sales'
    | 'refunds'
    | 'charges'
    | 'goods'
    | 'goodsBack'
    | `bill:${string}`
    | 'expected'
    | 'carried';
  /** Signed cents. The steps add up to the profit. */
  readonly cents: number;
}
export interface FeeCalculation {
  readonly terms: Terms;
  readonly month: string;
  readonly steps: readonly FeeStep[];
  readonly profit: number;
  readonly fee: number;
  readonly waitsFor: readonly string[];
  readonly payoutMissing: boolean;
  readonly leftOut: readonly string[];
  readonly carriesOn: number;
  /** Bills of the month that the two didn't agree to take off. */
  readonly notTaken: readonly string[];
  /** Older months whose fee changed after it was sent. */
  readonly corrections: readonly { readonly month: string; readonly cents: Cents }[];
}
/** Every step in whole cents, so that a client can add them up on paper. `carried` is a loss from before, zero or less. */
export function agreedFee(
  t: Terms,
  month: string,
  list: readonly Result[],
  carried = 0,
  /** A payout is missing, so nobody knows the profit of the month yet. */
  payoutMissing = false,
): FeeCalculation {
  const missing = t.goods ? list.filter((r) => r.goods === null).map((r) => r.sku) : [];
  const counted = t.goods ? list.filter((r) => r.goods !== null) : list;
  const cents = (f: (r: Result) => Micros): number =>
    Math.round(counted.reduce((a, r) => a + f(r), 0) / 10_000);
  const p = (r: Result, k: keyof Result['printed']): Micros => r.printed[k] ?? 0;
  const steps: FeeStep[] = [
    { id: 'sales', cents: cents((r) => p(r, 'price') + p(r, 'extras') + p(r, 'discount')) },
    { id: 'refunds', cents: cents((r) => p(r, 'refund')) },
    {
      id: 'charges',
      cents: cents((r) =>
        Object.entries(r.printed).reduce(
          (a, [k, v]) => (['price', 'extras', 'discount', 'refund'].includes(k) ? a : a + (v ?? 0)),
          0,
        ),
      ),
    },
  ];
  if (t.goods) {
    steps.push({ id: 'goods', cents: -cents((r) => r.goods ?? 0) });
    const back = cents((r) => r.goodsBack);
    if (back !== 0) steps.push({ id: 'goodsBack', cents: back });
  }
  for (const id of t.bills) {
    // Adverts that a report names and those for the whole shop are one bill to the two who agreed.
    const covers = (x: string) => x === id || (id === 'adverts' && x === 'advertsRest');
    const c = cents((r) => r.shares.reduce((a, s) => a + (covers(s.bill.id) ? s.best : 0), 0));
    if (c !== 0) steps.push({ id: `bill:${id}`, cents: -c });
  }
  if (t.expectedReturns) {
    const c = cents((r) => r.toCome);
    if (c !== 0) steps.push({ id: 'expected', cents: -c });
  }
  if (t.carryLoss && carried < 0) steps.push({ id: 'carried', cents: Math.round(carried) });
  const profit = steps.reduce((a, s) => a + s.cents, 0);
  const waits = t.withoutCost === 'wait' ? missing : [];
  const [whole = '0', part = ''] = t.percent.split('.');
  const scale = 100 * 10 ** part.length;
  const due =
    !payoutMissing &&
    waits.length === 0 &&
    profit > 0 &&
    (t.leastProfit === null || profit >= t.leastProfit);
  return {
    terms: t,
    month,
    steps,
    profit,
    fee: due ? Math.round((profit * Number(whole + part)) / scale) : 0,
    waitsFor: waits,
    payoutMissing,
    leftOut: t.withoutCost === 'leaveOut' ? missing : [],
    carriesOn: t.carryLoss && profit < 0 ? profit : 0,
    notTaken: [
      ...new Set(
        list
          .flatMap((r) => r.shares)
          .filter(
            (s) =>
              s.best > 0 && !t.bills.includes(s.bill.id === 'advertsRest' ? 'adverts' : s.bill.id),
          )
          .map((s) => (s.bill.id.startsWith('adverts') ? 'Adverts' : s.bill.name)),
      ),
    ],
    corrections: [],
  };
}

/** What was sent to the client for a month: the fee of that day, and which older months it settled. */
export interface Billed {
  /** The version of the agreement it was worked out with. A later version never reaches back. */
  readonly version?: number | undefined;
  readonly fee: Cents;
  readonly on: string;
  readonly settled: Readonly<Record<string, Cents>>;
}
/**
 * Months whose fee was sent and has changed since. Each difference is settled once, in the next fee
 * that is sent.
 */
export function corrections(
  billed: Readonly<Record<string, Billed>>,
  month: string,
  /** Null while it can't be said, because a cost or a payout is missing. Then nothing is settled yet. */
  feeNow: (month: string) => Cents | null,
): { month: string; cents: Cents }[] {
  const out: { month: string; cents: Cents }[] = [];
  for (const m of Object.keys(billed).sort()) {
    if (m >= month) continue;
    const settled = Object.entries(billed)
      .filter(([x]) => x > m && x < month)
      .reduce((a, [, b]) => a + (b.settled[m] ?? 0), 0);
    const now = feeNow(m);
    if (now === null) continue;
    const cents = now - (billed[m]?.fee ?? 0) - settled;
    if (cents !== 0) out.push({ month: m, cents });
  }
  return out;
}
