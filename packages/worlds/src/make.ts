import type { Batch, Bill, Business, Product } from './business.ts';
import { COLOURS, GOODS, OWNERS } from './goods.ts';
import { dice } from './random.ts';

/**
 * A business made from a seed. Prices, costs, speed, returns and the real causes of the shared bills
 * are drawn from wide, believable ranges, so that good and bad products both turn up often.
 */
export function makeBusiness(seed: string, days = 184, howMany?: number): Business {
  const d = dice(seed);
  const [owner, shop] = d.pick(OWNERS);
  const count = d.whole(4, 14);
  const things = [...GOODS]
    .map((g) => ({ g, k: d.next() }))
    .sort((a, b) => a.k - b.k)
    .slice(0, count)
    .map((x) => x.g);
  // A large shop sells the same goods in several colours, and fewer of each.
  const coloured = Array.from({ length: Math.max(0, (howMany ?? 0) - things.length) }, (_, i) => {
    const g = GOODS[i % GOODS.length] as (typeof GOODS)[number];
    const colour = COLOURS[(i * 7 + Math.floor(i / GOODS.length)) % COLOURS.length] as string;
    return { ...g, name: `${g.name}, ${colour}` };
  });
  const slower = howMany ? Math.min(1, 14 / howMany) : 1;
  const products: Product[] = [...things, ...coloured].map((good, i) => {
    const r = d.fork(`${good.thing}${i}`);
    const price = Math.round((good.price * r.between(0.85, 1.2)) / 100) * 100 - 1;
    const goods = Math.round(good.cost * r.between(0.9, 1.75));
    const perDay = Math.exp(r.between(-0.4, 3)) * slower;
    const jump = r.chance(0.35) ? r.between(1.1, 1.45) : r.chance(0.15) ? r.between(0.8, 0.95) : 1;
    const at = r.whole(1, 4);
    const lots = r.between(20, 45);
    const batches: Batch[] = Array.from({ length: Math.ceil((days + 20) / lots) + 1 }, (_, k) => {
      const each = Math.round(goods * (k >= at ? jump : 1));
      return {
        day: Math.round(k * lots) - 12,
        units: Math.ceil(perDay * lots * (k === 0 ? 1.5 : 1.02)),
        goods: each,
        duty: Math.round(each * r.between(0, 0.12)),
      };
    });
    const usualReturns = Math.min(0.3, good.returns * Math.exp(0.35 * r.bell()));
    return {
      sku: `${good.thing.slice(0, 3).toUpperCase()}-${100 + i}`,
      name: good.name,
      good,
      price,
      perDay,
      batches,
      returns: usualReturns,
      ...(r.chance(0.3)
        ? {
            returnsLater: {
              day: r.whole(30, 120),
              rate: Math.min(0.4, usualReturns * r.between(1.4, 3)),
            },
          }
        : {}),
      returnDays: r.between(10, 34),
      resell: r.between(0.2, 0.8),
      ads: Math.round(price * good.ads * r.between(0.2, 1.7)),
      brandPull: r.chance(0.25) ? 0 : Math.exp(0.9 * r.bell()),
    };
  });
  const sales = products.reduce((a, p) => a + p.price * p.perDay * 30, 0);
  const bills: Bill[] = [
    {
      name: 'Brand adverts',
      cents: Math.round(sales * d.between(0.02, 0.09)),
      cause: 'brand',
      stays: false,
    },
    {
      name: 'Workshop rent',
      cents: Math.round(sales * d.between(0.005, 0.04)),
      cause: 'space',
      stays: true,
    },
    {
      name: 'Packing help',
      cents: Math.round(sales * d.between(0.005, 0.03)),
      cause: 'units',
      stays: false,
    },
  ];
  return {
    id: seed,
    owner,
    shop,
    start: '2026-04-01',
    days,
    products,
    bills,
    freightPerFoot: Math.round(d.between(400, 1300)),
  };
}
