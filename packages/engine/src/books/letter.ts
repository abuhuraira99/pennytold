import type { Cents } from '../money.ts';
import type { FeeCalculation } from './agree.ts';
import type { Finished, Result } from './results.ts';
import { whyDifferent, type Moved, type MonthPart, type Snapshot } from './memory.ts';

/** The monthly letter to a client. Written from the figures by rules, so it can't say what isn't so. */
export type Piece = string | { readonly money: Cents; readonly strong?: boolean };
export type Paragraph = readonly Piece[];
export interface Letter {
  readonly month: string;
  readonly headline: Paragraph;
  readonly paragraphs: readonly Paragraph[];
  readonly moved: {
    readonly intro: Paragraph;
    readonly rows: readonly { readonly what: string; readonly cents: Cents }[];
  } | null;
  readonly products: readonly {
    readonly sku: string;
    readonly name: string;
    readonly perSale: Cents;
    readonly total: Cents;
    readonly low: Cents;
    readonly high: Cents;
    readonly verdict: Result['verdict'];
  }[];
  readonly questions: readonly Paragraph[];
  readonly fee: FeeCalculation | null;
}
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const monthName = (month: string, year = false): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? month}${year ? ` ${month.slice(0, 4)}` : ''}`;
export const many = (n: number, one: string, more = `${one}s`): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const cents = (m: number): Cents => Math.round(m / 10_000);

export const PART_WORDS: Readonly<
  Record<MonthPart, { readonly more: string; readonly less: string }>
> = {
  sales: { more: 'Customers paid more', less: 'Customers paid less' },
  refunds: { more: 'Fewer refunds', less: 'More refunds' },
  charges: { more: 'Lower Amazon fees', less: 'Higher Amazon fees' },
  goods: { more: 'The goods cost less', less: 'The goods cost more' },
  bills: { more: 'Smaller shared bills', less: 'Larger shared bills' },
  expected: { more: 'Fewer returns still expected', less: 'More returns still expected' },
};

export function letter(o: {
  readonly month: string;
  readonly results: readonly Result[];
  readonly names: ReadonlyMap<string, string>;
  readonly now: Snapshot;
  readonly last: Snapshot | null;
  readonly finished: Finished;
  readonly fee: FeeCalculation | null;
  readonly question: (r: Result) => string | null;
}): Letter {
  const { now, last, finished: f } = o;
  const name = monthName(o.month);
  const known = o.results.filter((r) => r.left !== null);
  const losing = known
    .filter((r) => (r.left?.best ?? 0) < 0)
    .sort((a, b) => (a.left?.best ?? 0) - (b.left?.best ?? 0));
  const best = [...known].sort((a, b) => (b.left?.best ?? 0) - (a.left?.best ?? 0))[0];
  const call = (r: Result) => o.names.get(r.sku) ?? r.sku;
  const open = f.held >= 1 ? ' so far' : '';
  const headline: Paragraph =
    now.profit >= 0
      ? [`${name}${open} left `, { money: now.profit, strong: true }, '.']
      : [`${name}${open} cost you `, { money: -now.profit, strong: true }, '.'];
  const paragraphs: Paragraph[] = [];
  paragraphs.push([
    `You sold ${many(now.units, 'item')} and customers paid `,
    { money: now.parts.sales },
    `. ${many(now.returned, 'item')} came back.`,
    ...(best && (best.left?.best ?? 0) > 0
      ? [
          ` The ${call(best).toLowerCase()} did most of the work and left `,
          { money: cents(best.left?.best ?? 0) },
          '.',
        ]
      : []),
  ]);
  if (losing.length === 1 && losing[0])
    paragraphs.push([
      `One product lost money: the ${call(losing[0]).toLowerCase()}, `,
      { money: -cents(losing[0].left?.best ?? 0) },
      ' over the month.',
    ]);
  else if (losing.length > 1 && losing[0])
    paragraphs.push([
      `${losing.length} products lost money, together `,
      { money: -cents(losing.reduce((a, r) => a + (r.left?.best ?? 0), 0)) },
      `. The ${call(losing[0]).toLowerCase()} lost the most.`,
    ]);
  if (f.held >= 1)
    paragraphs.push([
      `About ${many(Math.round(f.held), 'sale')} of ${name} ${Math.round(f.held) === 1 ? 'isn’t' : 'aren’t'} in here yet, because Amazon pays them out about a week after they are delivered. They will be in the next letter.`,
    ]);
  const share = Math.round(f.share * 100);
  if (share < 99)
    paragraphs.push([
      `${name} is ${share}% finished. `,
      ...(f.refundsToCome >= 0.5
        ? [
            `About ${many(Math.round(f.refundsToCome), 'return')} will probably still arrive. We have already taken off `,
            { money: Math.max(0, cents(f.toCome)) } as Piece,
            ' for them. ',
          ]
        : []),
      ...(f.billsToCome.length > 0
        ? [
            `${f.billsToCome.map((b) => b.name).join(' and ')} hasn’t been billed yet, so that part is an estimate.`,
          ]
        : []),
    ]);
  if (now.withoutCost.length > 0)
    paragraphs.push([
      `We left out ${many(now.withoutCost.length, 'product')} because nobody has told us what ${now.withoutCost.length === 1 ? 'it costs' : 'they cost'}.`,
    ]);
  let moved: Letter['moved'] = null;
  // Half a month can't be compared with a whole one.
  if (last && last.month !== now.month && f.held < 1) {
    const m = whyDifferent(last, now);
    if (m.by !== 0)
      moved = {
        intro: [
          `${name} left `,
          { money: Math.abs(m.by) },
          ` ${m.by > 0 ? 'more' : 'less'} than ${monthName(last.month)}. Here is where the difference comes from.`,
        ],
        rows: rowsOf(m),
      };
  }
  // The same question for several products is asked once.
  const asked = new Map<string, string[]>();
  for (const r of [...known]
    .filter((x) => x.verdict === 'depends' && x.reasons[0])
    .sort((a, b) => (b.reasons[0]?.swing ?? 0) - (a.reasons[0]?.swing ?? 0))) {
    const q = o.question(r);
    if (!q) continue;
    if (!asked.has(q) && asked.size === 3) continue;
    const names = asked.get(q) ?? [];
    if (names.length < 4) asked.set(q, [...names, call(r)]);
  }
  const questions = [...asked].map(([q, names]): Paragraph => [
    `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}` : (names[0] ?? '')}: ${q}`,
  ]);
  return {
    month: o.month,
    headline,
    paragraphs,
    moved,
    questions,
    fee: o.fee,
    products: known
      .map((r) => ({
        sku: r.sku,
        name: call(r),
        perSale: Math.round(cents(r.left?.best ?? 0) / Math.max(1, r.units)),
        total: cents(r.left?.best ?? 0),
        low: cents(r.left?.low ?? 0),
        high: cents(r.left?.high ?? 0),
        verdict: r.verdict,
      }))
      .sort((a, b) => b.total - a.total),
  };
}
export const rowsOf = (m: Moved) =>
  m.pieces.map((p) => ({
    what: PART_WORDS[p.part][p.cents > 0 ? 'more' : 'less'],
    cents: p.cents,
  }));
