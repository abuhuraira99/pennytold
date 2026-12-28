/**
 * Replays invented months day by day: how close was the forecast of late refunds, and how far was
 * the profit of the shop from its final value?
 *
 *   node scripts/measure-unfinished.ts <set> <businesses>
 */
import * as e from '@pennytold/engine';
import * as w from '@pennytold/worlds';
import { shopOf } from './world-shop.ts';
import { inShards } from './shards.ts';

const [set = 'fresh', count = '40'] = process.argv.slice(2);
const DAYS = [0, 7, 14, 28, 42];
const MONTH = '2026-07';
interface Row {
  wait: number;
  final: number;
  seen: number;
  said: number;
  profitOff: number;
  closedOff: number;
  sales: number;
  finished: number;
  /** The part of the month that is in a payout file at all. */
  all: number;
}

function one(s: number): Row[] {
  const b = w.makeBusiness(`${set}-${s}`);
  const h = w.live(b);
  const end = w.daysBetween(b.start, '2026-07-31');
  const all = shopOf(h, end + 120);
  const last = e.results(all.shop, MONTH);
  const profit = (list: readonly e.Result[]) =>
    list.reduce((a, r) => a + (r.left?.best ?? 0), 0) / 10_000;
  const units = new Map(last.map((r) => [r.sku, r.units]));
  const end120 = new Map(last.map((r) => [r.sku, r]));
  return DAYS.map((wait) => {
    // The payout files that exist on this day. Newer sales are held back and refunds after the last
    // payout are unknown. The final figures are cut to the sales that are in these files.
    const { shop } = shopOf(h, end + wait);
    const list = e.results(shop, MONTH);
    const part = (r: e.Result) => r.units / Math.max(1, units.get(r.sku) ?? 1);
    const arrived = list.reduce((a, r) => a + r.returns.arrived, 0);
    const said = arrived + list.reduce((a, r) => a + r.returns.toCome, 0);
    const f = e.finished(shop, MONTH, list);
    const truly = list.reduce(
      (a, r) => a + ((end120.get(r.sku)?.left?.best ?? 0) / 10_000) * part(r),
      0,
    );
    // Closing the month today would take no late refund into account.
    const closed = profit(list) + list.reduce((a, r) => a + r.toCome, 0) / 10_000;
    const sales = list.reduce((a, r) => a + (r.printed.price ?? 0), 0) / 10_000;
    const all =
      list.reduce((a, r) => a + r.units, 0) / [...units.values()].reduce((a, n) => a + n, 0);
    return {
      wait,
      final: list.reduce((a, r) => a + (end120.get(r.sku)?.returns.arrived ?? 0) * part(r), 0),
      seen: arrived,
      said,
      profitOff: Math.abs(profit(list) - truly),
      closedOff: Math.abs(closed - truly),
      sales,
      finished: f.share,
      all,
    };
  });
}
const rows = (
  await inShards('scripts/measure-unfinished.ts', process.argv.slice(2), Number(count), one)
).flat();
console.log(`Set "${set}", ${count} businesses, sales of July 2026`);
for (const wait of DAYS) {
  const r = rows.filter((x) => x.wait === wait);
  const sum = (f: (x: Row) => number) => r.reduce((a, x) => a + f(x), 0);
  const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(
    `${String(wait).padStart(2)} days after the month: ${pc(sum((x) => x.all) / r.length)} of the sales were in a file, ${pc(sum((x) => x.seen) / sum((x) => x.final))} of the refunds were in. Forecast of all of them off by ${pc(sum((x) => Math.abs(x.said - x.final)) / sum((x) => x.final))} per shop. Profit off by ${pc(sum((x) => x.profitOff) / sum((x) => x.sales))} of sales, ${pc(sum((x) => x.closedOff) / sum((x) => x.sales))} when the month is closed as it is. Called ${pc(sum((x) => x.finished) / r.length)} finished`,
  );
}
