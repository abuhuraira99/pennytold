import type { Batch, Business, Product } from './business.ts';
import { good } from './goods.ts';

/** The shops of the showpiece. Each has an owner, three products and one thing that fools a dashboard. */
export interface Shop {
  readonly business: Business;
  /** The night of the decision, counted in days from the start. */
  readonly tonight: number;
  readonly trap: string;
}
/** A delivery every 30 days. The maker's price may change from a delivery on. */
const deliveries = (perDay: number, prices: readonly number[], duty = 0.05): Batch[] =>
  Array.from({ length: 8 }, (_, i) => {
    const goods = prices[Math.min(i, prices.length - 1)] ?? 0;
    return {
      day: i * 30 - 12,
      units: Math.ceil(perDay * (i === 0 ? 44 : 30.5)),
      goods,
      duty: Math.round(goods * duty),
    };
  });

const item = (thing: string, o: Partial<Product> & { perDay: number }): Product => {
  const g = good(thing);
  return {
    sku: thing.toUpperCase(),
    name: g.name,
    good: g,
    price: g.price,
    batches: deliveries(o.perDay, [g.cost]),
    returns: g.returns,
    returnDays: 18,
    resell: 0.5,
    ads: Math.round(g.price * g.ads),
    brandPull: 1,
    ...o,
  };
};

export const SHOPS: readonly Shop[] = [
  {
    trap: 'late returns and an old cost',
    tonight: 92,
    business: {
      id: 'hollow-pine',
      owner: 'Marta',
      shop: 'Hollow Pine',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 900,
      products: [
        item('lunchbox', {
          perDay: 21,
          returns: 0.07,
          returnsLater: { day: 35, rate: 0.16 },
          returnDays: 34,
          resell: 0.25,
          batches: deliveries(21, [520, 705]),
          price: 2499,
          ads: 190,
          brandPull: 2.6,
        }),
        item('teapot', {
          perDay: 4.2,
          returns: 0.04,
          returnDays: 12,
          resell: 0.7,
          price: 3899,
          batches: deliveries(4.2, [1530]),
          ads: 260,
          brandPull: 0.4,
        }),
        item('mug', {
          perDay: 9,
          price: 1699,
          returns: 0.02,
          returnDays: 14,
          resell: 0.7,
          ads: 110,
          brandPull: 1,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 190_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 69_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 48_000, cause: 'units', stays: false },
      ],
    },
  },
];
