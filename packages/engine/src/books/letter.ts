import type { Cents } from '../money.ts';
import type { FeeCalculation } from './agree.ts';
import type { Finished, Result } from './results.ts';
import { pieceWords, whyDifferent, type Moved, type Snapshot } from './memory.ts';
import { together } from './together.ts';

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
  /** What was decided and what is worth asking Amazon about. */
  readonly plans: readonly Paragraph[];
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

export function letter(o: {
  readonly month: string;
  readonly results: readonly Result[];
  readonly names: ReadonlyMap<string, string>;
  readonly now: Snapshot;
  readonly last: Snapshot | null;
  readonly finished: Finished;
  readonly fee: FeeCalculation | null;
  readonly question: (r: Result) => string | null;
  readonly plans?: readonly Paragraph[];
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
      ? ['You made ', { money: now.profit, strong: true }, ` in ${name}${open}.`]
      : [`${name}${open} cost you `, { money: -now.profit, strong: true }, '.'];
  const paragraphs: Paragraph[] = [];
  const range = together(o.results);
  paragraphs.push(
    range.low < 0 && range.high > 0
      ? [
          'That is after all costs we know of. Nine times out of ten the truth lies between a loss of ',
          { money: -cents(range.low) },
          ' and a profit of ',
          { money: cents(range.high) },
          '.',
        ]
      : [
          'That is after all costs we know of. Nine times out of ten the truth lies between ',
          { money: Math.min(Math.abs(cents(range.low)), Math.abs(cents(range.high))) },
          ' and ',
          { money: Math.max(Math.abs(cents(range.low)), Math.abs(cents(range.high))) },
          '.',
        ],
  );
  paragraphs.push([
    `You sold ${many(now.units, 'item')} and customers paid `,
    { money: now.parts.sales ?? 0 },
    `. ${many(now.returned, 'item')} came back.`,
    ...(best && (best.left?.best ?? 0) > 0
      ? [
          ` The ${call(best).toLowerCase()} earned the most, `,
          { money: cents(best.left?.best ?? 0) },
          '.',
        ]
      : []),
  ]);
  if (losing.length === 1 && losing[0])
    paragraphs.push([
      losing[0].verdict === 'loses'
        ? `One product lost money: the ${call(losing[0]).toLowerCase()}, `
        : `One product probably lost money: the ${call(losing[0]).toLowerCase()}, about `,
      { money: -cents(losing[0].left?.best ?? 0) },
      losing[0].verdict === 'loses'
        ? ' over the month.'
        : ' over the month. How sure that is depends on how some bills are shared, so we want to look closer before anybody decides.',
    ]);
  else if (losing.length > 1 && losing[0])
    paragraphs.push([
      `${losing.length} products ${losing.every((r) => r.verdict === 'loses') ? 'lost' : 'probably lost'} money, together `,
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
    `${q} (${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}` : (names[0] ?? '')})`,
  ]);
  return {
    month: o.month,
    headline,
    paragraphs,
    moved,
    questions,
    plans: o.plans ?? [],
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
/** The largest pieces one by one, and the crumbs together. */
export function rowsOf(m: Moved): { what: string; cents: Cents }[] {
  const big = m.pieces.slice(0, 5);
  const rest = m.pieces.slice(5).reduce((a, p) => a + p.cents, 0);
  return [
    ...big.map((p) => ({ what: pieceWords(p), cents: p.cents })),
    ...(rest !== 0 ? [{ what: 'Everything else', cents: rest }] : []),
  ];
}
