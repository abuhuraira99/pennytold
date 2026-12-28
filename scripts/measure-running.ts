/**
 * Does the range of a whole shop hold while its month is still running? Bills are typed for the
 * whole month, sales are only there in part, and Amazon holds back the newest ones.
 *
 *   node scripts/measure-running.ts <set> <businesses>
 */
import * as e from '@pennytold/engine';
import * as w from '@pennytold/worlds';
import { shopOf } from './world-shop.ts';

const [set = 'tune', count = '40'] = process.argv.slice(2);
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
console.log(`Set "${set}", ${count} businesses, months looked at before they are over`);
for (const [month, day] of [
  ['2026-06', 24],
  ['2026-07', 23],
  ['2026-08', 19],
  ['2026-07', 31],
] as const) {
  const t = {
    shops: 0,
    inside: 0,
    below: 0,
    width: 0,
    error: 0,
    seen: 0,
    need: [] as number[],
    n: 0,
    ok: 0,
  };
  for (let s = 0; s < Number(count); s++) {
    const b = w.makeBusiness(`${set}-${s}`);
    const h = w.live(b);
    const asOf = w.daysBetween(b.start, `${month}-${String(day)}`);
    const { shop } = shopOf(h, asOf, { running: month });
    const list = e.results(shop, month);
    let real = 0;
    let sales = 0;
    let units = 0;
    let all = 0;
    for (const [sku, truth] of h.truth.get(month) ?? []) {
      const r = list.find((x) => x.sku === sku);
      all += truth.units;
      if (!r?.left || r.units === 0) continue;
      const seen = Math.min(1, r.units / Math.max(1, truth.units));
      const left = w.trulyLeft(truth) * 10_000 * seen;
      real += left;
      sales += truth.revenue * 10_000 * seen;
      units += r.units;
      if (r.units >= 5) {
        t.n++;
        if (left >= r.left.low && left <= r.left.high) t.ok++;
      }
    }
    if (units === 0) continue;
    const x = e.together(list);
    t.shops++;
    t.seen += units / Math.max(1, all);
    if (real >= x.low && real <= x.high) t.inside++;
    else if (real < x.low) t.below++;
    t.width += (x.high - x.low) / sales;
    t.error += Math.abs(x.best - real) / sales;
    t.need.push(Math.abs(x.best - real) / Math.max(1, x.high - x.best));
  }
  t.need.sort((a, b) => a - b);
  console.log(
    `${day} ${month}: whole shop inside ${t.inside} of ${t.shops} (${t.below} below), width ${pc(t.width / t.shops)} of sales, best estimate off by ${pc(t.error / t.shops)}, sales seen ${pc(t.seen / t.shops)}, single products inside ${pc(t.ok / Math.max(1, t.n))}, nine in ten need the width times ${(t.need[Math.floor(t.need.length * 0.9)] ?? 0).toFixed(2)}`,
  );
}
