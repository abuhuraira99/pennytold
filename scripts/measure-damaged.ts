/**
 * Breaks files in nine ways and counts how often it is noticed. A total that is quietly wrong is the
 * worst thing this program could do.
 *
 *   node scripts/measure-damaged.ts [times]
 */
import * as e from '@pennytold/engine';
import { usFees } from '@pennytold/fees';
import * as w from '@pennytold/worlds';

const times = Number(process.argv[2] ?? 60);
const bytes = (s: string) => new TextEncoder().encode(s);
type Files = [string, string][];
const pick = (d: w.Dice, rows: string[]) => d.whole(2, rows.length - 2);
const edit = (files: Files, f: (rows: string[]) => string[]): Files =>
  files.map(([n, t], i) => (i === 1 ? [n, f(t.split('\r\n')).join('\r\n')] : [n, t]));
const amountOf = (row: string) => row.split('\t').length;

const WAYS: Record<string, (files: Files, d: w.Dice) => Files> = {
  'a line is missing': (f, d) =>
    edit(f, (r) => r.filter((_, i, a) => i !== Math.min(a.length - 2, pickOnce(d, r)))),
  'lines came twice': (f, d) =>
    edit(f, (r) => {
      const at = pick(d, r);
      const n = d.whole(1, 40);
      return [...r.slice(0, at + n), ...r.slice(at, at + n), ...r.slice(at + n)];
    }),
  'the download was cut off': (f, d) =>
    edit(f, (r) => {
      const t = r.join('\r\n');
      return t.slice(0, Math.floor(t.length * d.between(0.2, 0.95))).split('\r\n');
    }),
  'a column has another name': (f, d) =>
    edit(f, (r) => [
      r[0]!.replace(
        ['amount', 'transaction-type', 'settlement-id', 'posted-date'][d.whole(0, 3)] as string,
        'value',
      ),
      ...r.slice(1),
    ]),
  'one amount has a wrong digit': (f, d) =>
    edit(f, (r) => {
      const at = pick(d, r);
      return r.map((x, i) =>
        i === at
          ? x.replace(
              /(\d)\.(\d\d)(\t|$)/,
              (_, a: string, c: string, z: string) => `${(Number(a) + 1) % 10}.${c}${z}`,
            )
          : x,
      );
    }),
  'an amount is a word': (f, d) =>
    edit(f, (r) => {
      const at = pick(d, r);
      return r.map((x, i) => (i === at ? x.replace(/-?\d+\.\d\d(\t|$)/, 'n/a$1') : x));
    }),
  'a payout is missing': (f) => f.filter((_, i) => i !== 1),
  'one file is in another currency': (f) =>
    edit(f, (r) => r.map((x) => x.replace(/\tUSD(\t|$)/, '\tCAD$1'))),
  'a fee nobody has seen': (f, d) =>
    edit(f, (r) => {
      const at = pick(d, r);
      return r.map((x, i) =>
        i === at
          ? x.replace(/Commission|FBAPerUnitFulfillmentFee|Principal/, 'CosmicHandlingFee')
          : x,
      );
    }),
};
let memo = -1;
function pickOnce(d: w.Dice, r: string[]): number {
  if (memo < 0) memo = pick(d, r);
  return memo;
}
void amountOf;

const totals: Record<string, { tried: number; noticed: number; harmless: number; quiet: number }> =
  {};
let clean = 0;
for (let i = 0; i < times; i++) {
  const h = w.live(w.makeBusiness(`damaged-${i}`, 70));
  const files: Files = w
    .payouts(h)
    .slice(0, 4)
    .map((p) => [`${p.start}.txt`, w.settlementText(p)]);
  const read = async (fs: Files) => {
    const book = new e.ClientBook(usFees);
    for (const [n, t] of fs) await book.add(n, bytes(t));
    const sum = new Map<string, number>();
    for (const p of book.ledger.payouts) sum.set(p.currency, (sum.get(p.currency) ?? 0) + p.sum);
    const said =
      [...book.reports.flatMap((r) => r.troubles), ...book.gaps()].length > 0 ||
      book.reports.some((r) => r.kind === 'unknown');
    const unknown = book.ledger.size > 0 && book.shop().shop.months.unknown.length > 0;
    return {
      said: said || unknown || book.currencies.length > 1,
      total: JSON.stringify([
        [...sum],
        book.ledger.size > 0
          ? [...book.shop().shop.months.cells].map(([m, c]) => [
              m,
              [...c].map(([s, x]) => [s, x.by]),
            ])
          : [],
      ]),
    };
  };
  const right = await read(files);
  if (!right.said) clean++;
  for (const [name, breakIt] of Object.entries(WAYS)) {
    memo = -1;
    const broken = breakIt(files, w.dice(`${name}-${i}`));
    if (JSON.stringify(broken) === JSON.stringify(files)) continue;
    const got = await read(broken);
    const t = (totals[name] ??= { tried: 0, noticed: 0, harmless: 0, quiet: 0 });
    t.tried++;
    if (got.said) t.noticed++;
    else if (got.total === right.total) t.harmless++;
    else t.quiet++;
  }
}
console.log(`${clean} of ${times} whole sets of files gave no false alarm`);
for (const [name, t] of Object.entries(totals))
  console.log(
    `${name}: noticed ${t.noticed} of ${t.tried}, read right all the same ${t.harmless}, quietly wrong ${t.quiet}`,
  );
