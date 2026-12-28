/**
 * Do the ranges hold nine times out of ten? And are the decisions better than the usual way's?
 *
 *   node scripts/measure-ranges.ts <set> <businesses>
 *
 * "tune" is the set the numbers in the engine were chosen on. Report "check", which was not used.
 */
import * as e from '@pennytold/engine';
import * as w from '@pennytold/worlds';
import { shopOf } from './world-shop.ts';
import { inShards } from './shards.ts';

const [set = 'check', count = '60'] = process.argv.slice(2);
const waits = [9, 25, 60];
interface Tally {
  /** Whole shops, and how many of their totals lay inside the range. */
  shops: number;
  shopsInside: number;
  seen: number;
  n: number;
  inside: number;
  below: number;
  above: number;
  width: number;
  error: number;
  usualError: number;
  price: number;
}
const empty = (): Tally => ({
  shops: 0,
  shopsInside: 0,
  seen: 0,
  n: 0,
  inside: 0,
  below: 0,
  above: 0,
  width: 0,
  error: 0,
  usualError: 0,
  price: 0,
});
type Verdicts = Record<string, { n: number; wrong: number }>;
function one(s: number): { by: [number, Tally][]; verdicts: Verdicts; sums: number } {
  const by = new Map<number, Tally>(waits.map((x) => [x, empty()]));
  const verdicts: Verdicts = {
    makes: { n: 0, wrong: 0 },
    loses: { n: 0, wrong: 0 },
    depends: { n: 0, wrong: 0 },
  };
  let sums = 0;
  const b = w.makeBusiness(`${set}-${s}`);
  const h = w.live(b);
  for (const wait of waits) {
    const month = '2026-07';
    const asOf = w.daysBetween(b.start, '2026-07-31') + wait;
    const { shop, ledger } = shopOf(h, asOf);
    if (e.unaccounted(ledger, shop.months) !== 0) throw new Error('A penny is missing');
    const list = e.results(shop, month);
    const usual = w.usualWay(
      h,
      w.daysBetween(b.start, '2026-07-01'),
      w.daysBetween(b.start, '2026-08-01'),
    );
    // The shares of every bill must be the bill again.
    for (const bill of e.allBills(shop, month, e.dayNumber(shop.today))) {
      const got = list.reduce(
        (a, r) => a + (r.shares.find((x) => x.bill.id === bill.id)?.best ?? 0),
        0,
      );
      if (!bill.exact && got !== bill.cents * 10_000)
        throw new Error(`${bill.name}: ${got} of ${bill.cents * 10_000}`);
      sums++;
    }
    const t = by.get(wait) as Tally;
    let shopReal = 0;
    let units = 0;
    let trueUnits = 0;
    for (const r of list) {
      const truth = h.truth.get(month)?.get(r.sku);
      if (!truth) continue;
      // Sales that are still held back are in no file. The answer is about the ones that are.
      const seen = Math.min(1, r.units / Math.max(1, truth.units));
      units += r.units;
      trueUnits += truth.units;
      const real = w.trulyLeft(truth) * 10_000 * seen;
      shopReal += real;
      if (r.units < 5 || !r.left) continue;
      const { low, best, high } = r.left;
      t.n++;
      if (real < low) t.below++;
      else if (real > high) t.above++;
      else t.inside++;
      const sales = truth.revenue * 10_000 * seen;
      t.width += (high - low) / sales;
      t.error += Math.abs(best - real) / sales;
      t.usualError +=
        Math.abs((usual.find((u) => u.sku === r.sku)?.profit ?? 0) * 10_000 * seen - real) / sales;
      if (wait === 25) {
        const v = verdicts[r.verdict];
        if (v) {
          v.n++;
          if ((r.verdict === 'makes' && real < 0) || (r.verdict === 'loses' && real >= 0))
            v.wrong++;
        }
      }
    }
    const all = e.together(list);
    t.shops++;
    t.seen += units / Math.max(1, trueUnits);
    if (shopReal >= all.low && shopReal <= all.high) t.shopsInside++;
  }
  return { by: [...by], verdicts, sums };
}
const parts = await inShards(
  'scripts/measure-ranges.ts',
  process.argv.slice(2),
  Number(count),
  one,
);
const by = new Map<number, Tally>(waits.map((x) => [x, empty()]));
const verdicts: Verdicts = {};
let sums = 0;
for (const p of parts) {
  sums += p.sums;
  for (const [wait, t] of p.by) {
    const all = by.get(wait) as Tally;
    for (const k of Object.keys(t) as (keyof Tally)[]) all[k] += t[k];
  }
  for (const [k, v] of Object.entries(p.verdicts)) {
    const all = (verdicts[k] ??= { n: 0, wrong: 0 });
    all.n += v.n;
    all.wrong += v.wrong;
  }
}
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
console.log(
  `Set "${set}", ${count} businesses, sales of July 2026, ${sums} bills shared out exactly`,
);
for (const [wait, t] of by)
  console.log(
    `${String(wait).padStart(3)} days after the month: ${t.n} products, truth inside ${pc(t.inside / t.n)} (below ${pc(t.below / t.n)}, above ${pc(t.above / t.n)}), width ${pc(t.width / t.n)} of sales, usual error ${pc(t.usualError / t.n)}, ours ${pc(t.error / t.n)}, sales seen ${pc(t.seen / t.shops)}, whole shop inside ${t.shopsInside} of ${t.shops}`,
  );
for (const [k, v] of Object.entries(verdicts))
  console.log(`${k.padEnd(8)} ${v.n}, wrong ${v.wrong}`);
