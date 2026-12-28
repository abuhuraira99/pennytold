/**
 * Which products would be dropped, and what did wrong decisions cost? On invented businesses, where
 * the truth is known.
 *
 *   node scripts/measure-decisions.ts <set> <businesses>
 *
 * A product should go when the shop would have more money without it, counting only bills that stop.
 */
import * as e from '@pennytold/engine';
import * as w from '@pennytold/worlds';
import { shopOf } from './world-shop.ts';
import { inShards } from './shards.ts';

const [set = 'check', count = '60'] = process.argv.slice(2);
type Way = 'usual' | 'careful' | 'sure' | 'leaning';
interface Score {
  wronglyKept: number;
  wronglyDropped: number;
  keptCost: number;
  droppedCost: number;
  open: number;
  openWrong: number;
  right: number;
}
const zero = (): Score => ({
  wronglyKept: 0,
  wronglyDropped: 0,
  keptCost: 0,
  droppedCost: 0,
  open: 0,
  openWrong: 0,
  right: 0,
});
type Bin = { n: number; gone: number };
interface Part {
  score: Record<Way, Score>;
  honest: Bin[];
  products: number;
  bad: number;
}
function one(s: number): Part {
  const score: Record<Way, Score> = {
    usual: zero(),
    careful: zero(),
    sure: zero(),
    leaning: zero(),
  };
  /** Of the products said to be better gone in 7 to 8 of 10 ways, how many really were? */
  const honest = Array.from({ length: 10 }, () => ({ n: 0, gone: 0 }));
  let products = 0;
  let bad = 0;
  const b = w.makeBusiness(`${set}-${s}`);
  const h = w.live(b);
  const month = '2026-07';
  const first = w.daysBetween(b.start, `${month}-01`);
  const usual = w.usualWay(h, first, first + 31);
  // The careful version waits a month for returns and types in the newest cost.
  const later = w.live({ ...b, products: b.products.map((p) => ({ ...p, batches: p.batches })) });
  const refunds = (sku: string) =>
    later.events.filter(
      (x) =>
        x.kind === 'refund' &&
        x.sku === sku &&
        x.sold >= first &&
        x.sold < first + 31 &&
        x.day < first + 61,
    );
  const { shop } = shopOf(h, first + 31 + 9);
  const list = e.results(shop, month);
  for (const u of usual) {
    const t = h.truth.get(month)?.get(u.sku);
    const p = b.products.find((x) => x.sku === u.sku);
    if (!t || !p || t.units < 5) continue;
    products++;
    const worth = w.trulyLost(b, t); // cents the shop would lose without it
    const shouldGo = worth < 0;
    if (shouldGo) bad++;
    const judge = (way: Way, drop: boolean | null) => {
      const x = score[way];
      if (drop === null) {
        x.open++;
        // An open question keeps the product. If it should have gone, that has a cost too.
        if (shouldGo) {
          x.openWrong++;
          x.keptCost += -worth;
        }
      } else if (drop && !shouldGo) {
        x.wronglyDropped++;
        x.droppedCost += worth;
      } else if (!drop && shouldGo) {
        x.wronglyKept++;
        x.keptCost += -worth;
      } else x.right++;
    };
    judge('usual', u.profit < 0);
    const newest = [...p.batches].filter((x) => x.day < first + 31).at(-1);
    const back = refunds(u.sku);
    const real = h.events.filter(
      (x) => x.kind === 'sale' && x.sku === u.sku && x.day >= first && x.day < first + 31,
    );
    const careful =
      real.reduce(
        (a, x) => a + (x.kind === 'sale' ? x.price - x.commission - x.closing - x.delivery : 0),
        0,
      ) -
      back.reduce(
        (a, x) =>
          a + (x.kind === 'refund' ? x.price - x.commissionBack + x.admin + x.processing : 0),
        0,
      ) -
      ((newest?.goods ?? 0) + (newest?.duty ?? 0)) * (real.length - back.length * 0.5) -
      u.ads -
      u.shared;
    judge('careful', careful < 0);
    const r = list.find((x) => x.sku === u.sku);
    const d = r ? e.dropping(r) : null;
    judge('sure', !d ? null : d.change.low > 0 ? true : d.change.high < 0 ? false : null);
    judge('leaning', !d ? null : d.betterWithout > 0.5);
    if (d) {
      const bin = honest[Math.min(9, Math.floor(d.betterWithout * 10))];
      if (bin) {
        bin.n++;
        if (shouldGo) bin.gone++;
      }
    }
  }
  return { score, honest, products, bad };
}
const parts = await inShards(
  'scripts/measure-decisions.ts',
  process.argv.slice(2),
  Number(count),
  one,
);
const score = {} as Record<Way, Score>;
const honest: Bin[] = Array.from({ length: 10 }, () => ({ n: 0, gone: 0 }));
let products = 0;
let bad = 0;
for (const p of parts) {
  products += p.products;
  bad += p.bad;
  p.honest.forEach((h, i) => {
    const all = honest[i] as Bin;
    all.n += h.n;
    all.gone += h.gone;
  });
  for (const [way, x] of Object.entries(p.score) as [Way, Score][]) {
    const all = (score[way] ??= zero());
    for (const k of Object.keys(x) as (keyof Score)[]) all[k] += x[k];
  }
}
console.log(
  `Set "${set}", ${count} businesses, ${products} products, ${bad} of them really cost the shop money`,
);
const $ = (c: number) => `$${Math.round(c / 100).toLocaleString('en-US')}`;
for (const [way, x] of Object.entries(score))
  console.log(
    `${way.padEnd(10)} right ${x.right}, wrongly dropped ${x.wronglyDropped} (${$(x.droppedCost)} a month), wrongly kept ${x.wronglyKept}, left open ${x.open} (${x.openWrong} of those should go), kept ones cost ${$(x.keptCost)}, all mistakes ${$(x.droppedCost + x.keptCost)}`,
  );

console.log('Said to be better gone in x of 10 ways, and how often that was so:');
console.log(honest.map((h, i) => `${i}-${i + 1}: ${h.gone} of ${h.n}`).join('   '));
