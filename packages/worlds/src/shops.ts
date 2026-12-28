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
  {
    trap: 'a big box that fills the ship',
    tonight: 92,
    business: {
      id: 'little-harbour',
      owner: 'Idris',
      shop: 'Little Harbour',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 3300,
      products: [
        item('birdhouse', {
          perDay: 13,
          price: 3999,
          batches: deliveries(13, [1010]),
          ads: 210,
          returns: 0.05,
          resell: 0.6,
        }),
        item('bell', {
          perDay: 7,
          price: 1499,
          batches: deliveries(7, [330]),
          ads: 170,
          returns: 0.02,
          resell: 0.8,
        }),
        item('lantern', {
          perDay: 8,
          price: 2999,
          batches: deliveries(8, [860]),
          ads: 330,
          returns: 0.05,
          resell: 0.6,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 36_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 52_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 39_000, cause: 'units', stays: false },
      ],
    },
  },
  {
    trap: 'none: the one that looks bad is bad',
    tonight: 92,
    business: {
      id: 'copper-lane',
      owner: 'Noor',
      shop: 'Copper Lane',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 700,
      products: [
        item('candle', {
          perDay: 12,
          price: 1999,
          batches: deliveries(12, [470]),
          ads: 160,
          returns: 0.02,
        }),
        item('puzzle', {
          perDay: 8,
          price: 1899,
          batches: deliveries(8, [760]),
          ads: 330,
          returns: 0.09,
          resell: 0.3,
        }),
        item('teapot', {
          perDay: 6,
          price: 4299,
          batches: deliveries(6, [1180]),
          ads: 260,
          returns: 0.05,
          resell: 0.6,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 70_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 60_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 40_000, cause: 'units', stays: false },
      ],
    },
  },
  {
    trap: 'adverts that only sell one thing',
    tonight: 92,
    business: {
      id: 'quiet-fox',
      owner: 'Tomas',
      shop: 'Quiet Fox',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 620,
      products: [
        item('helmet', {
          perDay: 10,
          price: 5299,
          batches: deliveries(10, [1720]),
          ads: 280,
          returns: 0.07,
          resell: 0.6,
          brandPull: 9,
        }),
        item('bottle', {
          perDay: 11,
          price: 2499,
          batches: deliveries(11, [690]),
          ads: 190,
          returns: 0.03,
          resell: 0.7,
          brandPull: 0.5,
        }),
        item('rope', {
          perDay: 6,
          price: 1599,
          batches: deliveries(6, [340]),
          ads: 130,
          returns: 0.03,
          resell: 0.7,
          brandPull: 0.2,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 335_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 52_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 38_000, cause: 'units', stays: false },
      ],
    },
  },
  {
    trap: 'a maker who raised the price in August',
    tonight: 92,
    business: {
      id: 'second-kettle',
      owner: 'Wren',
      shop: 'Second Kettle',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 780,
      products: [
        item('kettle', {
          perDay: 11,
          price: 4699,
          batches: deliveries(11, [1480, 1480, 2590]),
          ads: 260,
          returns: 0.05,
          resell: 0.6,
        }),
        item('mug', {
          perDay: 9,
          price: 1599,
          batches: deliveries(9, [390]),
          ads: 140,
          returns: 0.02,
          resell: 0.7,
        }),
        item('apron', {
          perDay: 6,
          price: 3199,
          batches: deliveries(6, [820]),
          ads: 210,
          returns: 0.09,
          resell: 0.8,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 80_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 64_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 40_000, cause: 'units', stays: false },
      ],
    },
  },
  {
    trap: 'none: the dashboard has it right again',
    tonight: 92,
    business: {
      id: 'blue-ladder',
      owner: 'Elif',
      shop: 'Blue Ladder',
      start: '2026-07-01',
      days: 184,
      freightPerFoot: 640,
      products: [
        item('bear', {
          perDay: 10,
          price: 2999,
          batches: deliveries(10, [700]),
          ads: 200,
          returns: 0.03,
        }),
        item('robot', {
          perDay: 7,
          price: 2999,
          batches: deliveries(7, [1190]),
          ads: 520,
          returns: 0.12,
          resell: 0.3,
        }),
        item('train', {
          perDay: 7,
          price: 3599,
          batches: deliveries(7, [1040]),
          ads: 240,
          returns: 0.04,
          resell: 0.6,
        }),
      ],
      bills: [
        { name: 'Brand adverts', cents: 70_000, cause: 'brand', stays: false },
        { name: 'Workshop rent', cents: 70_000, cause: 'space', stays: true },
        { name: 'Packing help', cents: 40_000, cause: 'units', stays: false },
      ],
    },
  },
];
