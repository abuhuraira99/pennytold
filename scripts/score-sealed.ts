/**
 * Scores the forty businesses somebody else made. The answers are read by this program and only
 * their sums are printed, so nobody can tune the engine to one of them.
 *
 *   node scripts/score-sealed.ts local/sealed          the score, once, when nothing changes any more
 *   node scripts/score-sealed.ts local/sealed --read   only whether the files are read right
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as e from '@pennytold/engine';
import { usFees } from '@pennytold/fees';

interface Bill {
  id: string;
  name: string;
  month: string;
  cents: number;
  split: 'bulk' | 'space' | 'units' | 'sales';
  stays: boolean;
}
interface Answer {
  sku: string;
  units: number;
  left: number;
  leftWithout: number;
}
/** The same ways of splitting the page offers to somebody who types a bill in. */
const KEYS: Record<Bill['split'], readonly e.Key[]> = {
  bulk: ['bulk', 'units'],
  space: ['space', 'bulk', 'equal'],
  units: ['units', 'sales'],
  sales: ['sales', 'units'],
};
const root = process.argv[2] ?? 'local/sealed';
const key = JSON.parse(readFileSync(join(root, 'key', 'answers.json'), 'utf8')) as unknown;
const answersOf = (id: string, month: string): Answer[] => {
  // The file may be a list or an object. Both are fine, as long as names and months are in it.
  const find = (x: unknown, name: string): unknown =>
    Array.isArray(x)
      ? x.find((y: Record<string, unknown>) => Object.values(y).includes(name))
      : (x as Record<string, unknown> | undefined)?.[name];
  const all = (key as { businesses?: unknown }).businesses ?? key;
  const b = find(all, id) as Record<string, unknown>;
  const m = find(b.months ?? b.answers ?? b, month) as Record<string, unknown> | Answer[];
  return (Array.isArray(m) ? m : (m.products ?? m.answers)) as Answer[];
};
const by = {
  finished: {
    n: 0,
    inside: 0,
    below: 0,
    above: 0,
    error: 0,
    sales: 0,
    width: 0,
    shops: 0,
    shopsIn: 0,
  },
  open: { n: 0, inside: 0, below: 0, above: 0, error: 0, sales: 0, width: 0, shops: 0, shopsIn: 0 },
};
const verdicts: Record<string, { n: number; wrong: number }> = {};
const drop = { n: 0, right: 0, wronglyDropped: 0, wronglyKept: 0, cost: 0, keepAll: 0 };
let payouts = 0;
let matched = 0;
let unplaced = 0;
let unknown = 0;
let units = 0;
let unitsOff = 0;
let missing = 0;
const lean = Array.from({ length: 10 }, () => ({ n: 0, yes: 0 }));

for (const id of readdirSync(join(root, 'files')).sort()) {
  const dir = join(root, 'files', id);
  const bills = JSON.parse(readFileSync(join(dir, 'bills.json'), 'utf8')) as Bill[];
  const ask = JSON.parse(readFileSync(join(dir, 'ask.json'), 'utf8')) as { months: string[] };
  const book = new e.ClientBook(usFees, {
    ...e.NO_SETTINGS,
    bills: bills.map((b) => ({
      id: b.id.replace(b.month, '').replace(/-$/, '') + b.name,
      name: b.name,
      cents: b.cents,
      from: b.month,
      to: b.month,
      keys: KEYS[b.split],
      stays: b.stays,
      trust: 'unsure',
    })),
  });
  for (const f of readdirSync(dir).filter((f) => !f.endsWith('.json')))
    await book.add(f, new Uint8Array(readFileSync(join(dir, f))));
  payouts += book.ledger.payouts.length;
  matched += book.ledger.payouts.filter((p) => p.stated === p.sum).length;
  unplaced += Math.abs(e.unaccounted(book.ledger, book.shop().shop.months));
  unknown += book.shop().shop.months.unknown.length;
  const sorted = [...ask.months].sort();
  for (const month of sorted) {
    const list = book.results(month);
    const answers = answersOf(id, month);
    const t = month === sorted[0] ? by.finished : by.open;
    let real = 0;
    for (const a of answers) {
      const r = list.find((x) => x.sku === a.sku);
      real += a.left;
      units += a.units;
      if (!r?.left) {
        missing++;
        continue;
      }
      unitsOff += Math.abs(r.units - a.units);
      if (a.units < 5) continue;
      const left = a.left * 10_000;
      const sales = r.printed.price ?? 0;
      t.n++;
      if (left < r.left.low) t.below++;
      else if (left > r.left.high) t.above++;
      else t.inside++;
      t.error += Math.abs(r.left.best - left);
      t.sales += sales;
      t.width += r.left.high - r.left.low;
      const v = (verdicts[r.verdict] ??= { n: 0, wrong: 0 });
      v.n++;
      if ((r.verdict === 'makes' && left < 0) || (r.verdict === 'loses' && left >= 0)) v.wrong++;
      const d = e.dropping(r);
      if (!d) continue;
      drop.n++;
      const should = a.leftWithout > 0;
      const says = d.betterWithout > 0.5;
      if (should === says) drop.right++;
      else if (says) drop.wronglyDropped++;
      else drop.wronglyKept++;
      if (should !== says) drop.cost += Math.abs(a.leftWithout);
      if (should) drop.keepAll += a.leftWithout;
      const c = lean[Math.min(9, Math.floor(d.betterWithout * 10))] as { n: number; yes: number };
      c.n++;
      if (should) c.yes++;
    }
    const all = e.together(list);
    t.shops++;
    if (real * 10_000 >= all.low && real * 10_000 <= all.high) t.shopsIn++;
  }
}
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
const usd = (c: number) => `$${Math.round(c / 100).toLocaleString('en-US')}`;
console.log(
  `${matched} of ${payouts} payouts match to the penny, ${unplaced} cents without a place, ${unknown} unknown lines`,
);
console.log(`Units read: ${units}, differing: ${unitsOff}. Products without an answer: ${missing}`);
if (process.argv.includes('--read')) process.exit(0);
for (const [name, t] of Object.entries(by))
  console.log(
    `${name}: ${t.n} products, truth inside ${pc(t.inside / t.n)} (below ${pc(t.below / t.n)}, above ${pc(t.above / t.n)}), best estimate off by ${pc(t.error / t.sales)} of sales, range ${pc(t.width / t.sales)} of sales, whole shop inside ${t.shopsIn} of ${t.shops}`,
  );
for (const [k, v] of Object.entries(verdicts)) console.log(`${k}: ${v.n}, wrong ${v.wrong}`);
console.log(
  `Dropping by the lean: ${drop.right} of ${drop.n} right, ${drop.wronglyDropped} wrongly dropped, ${drop.wronglyKept} wrongly kept, mistakes cost ${usd(drop.cost)}. Keeping everything costs ${usd(drop.keepAll)}`,
);
console.log(
  `Said better gone in x of 10 ways, and was: ${lean.map((c, i) => `${i}-${i + 1}: ${c.yes} of ${c.n}`).join('  ')}`,
);
