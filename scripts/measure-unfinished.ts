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
}

function one(s: number): Row[] {
  const b = w.makeBusiness(`${set}-${s}`);
  const h = w.live(b);
  const end = w.daysBetween(b.start, '2026-07-31');
  const all = shopOf(h, end + 120);
  const last = e.results(all.shop, MONTH);
  const profit = (list: readonly e.Result[]) =>
    list.reduce((a, r) => a + (r.left?.best ?? 0), 0) / 10_000;
  const final = last.reduce((a, r) => a + r.returns.arrived, 0);
  return DAYS.map((wait) => {
    // Sales reach a payout nine days late, so the ledger is read as if every sale were known. What is
    // measured here is the forecast of the refunds and bills, on the day somebody looks.
    const { shop } = shopOf(h, end + wait + w.HELD_DAYS);
    const today = w.dayAfter(b.start, end + wait);
    const known: e.Shop = { ...shop, today };
    const list = e.results(known, MONTH, today);
    const arrived = list.reduce((a, r) => a + r.returns.arrived, 0);
    const said = arrived + list.reduce((a, r) => a + r.returns.toCome, 0);
    const f = e.finished(known, MONTH, list);
    // Closing the month today would take no late refund into account.
    const closed = profit(list) + list.reduce((a, r) => a + r.toCome, 0) / 10_000;
    const sales = list.reduce((a, r) => a + (r.printed.price ?? 0), 0) / 10_000;
    return {
      wait,
      final,
      seen: arrived,
      said,
      profitOff: Math.abs(profit(list) - profit(last)),
      closedOff: Math.abs(closed - profit(last)),
      sales,
      finished: f.share,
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
    `${String(wait).padStart(2)} days after the month: ${pc(sum((x) => x.seen) / sum((x) => x.final))} of the refunds were in. Forecast of all of them off by ${pc(sum((x) => Math.abs(x.said - x.final)) / sum((x) => x.final))} per shop. Profit off by ${pc(sum((x) => x.profitOff) / sum((x) => x.sales))} of sales, ${pc(sum((x) => x.closedOff) / sum((x) => x.sales))} when the month is closed as it is. Called ${pc(sum((x) => x.finished) / r.length)} finished`,
  );
}
