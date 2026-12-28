import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import * as f from '../src/index.ts';

const book = f.usFees;
const DAYS = [
  '2026-05-01',
  '2026-12-01',
  '2027-01-14',
  '2027-01-15',
  '2027-02-16',
  '2027-02-17',
  '2027-10-14',
];
const TYPES: f.ProductType[] = ['nonApparel', 'apparel', 'dangerousGoods'];
const item = (
  sides: [number, number, number],
  ounces: number,
  type: f.ProductType = 'nonApparel',
) => ({
  parcel: { sides, ounces },
  category: 'Home and Kitchen',
  type,
});

describe('both sides of every limit', () => {
  test('every size tier: on the limit is in, a hair over is out', () => {
    let checked = 0;
    for (const day of ['2026-12-01', '2027-01-15']) {
      const rows = book.find('sizeTiers', day)?.rows ?? [];
      for (const r of rows) {
        const n = (k: string) => (r[k] === null || r[k] === undefined ? null : Number(r[k]));
        const [L, M, S, W] = [n('longestIn'), n('medianIn'), n('shortestIn'), n('upToOz')];
        if (L === null || M === null || S === null || W === null) continue;
        // A light item that touches one side limit and stays far from the others.
        const probe = (sides: [number, number, number], oz: number) =>
          f.sizeOf(book, { sides, ounces: oz }, day).tier;
        const small = r.tier === 'Small standard';
        const cases: [string, [number, number, number], [number, number, number]][] = [
          ['longest', [L, 1, 0.5], [L + 0.01, 1, 0.5]],
          ['median', [Math.max(M, 1), M, 0.5], [M + 0.01, M + 0.01, 0.5]],
          ['shortest', [S, S, S], [S + 0.01, S + 0.01, S + 0.01]],
        ];
        for (const [, on, over] of cases) {
          // A 20 inch cube weighs 57 lb by volume, so some side limits can never be reached.
          if (((on[0] * on[1] * on[2]) / 139) * 16 > W) continue;
          const at = rows.findIndex((x) => x.tier === probe(on, 1));
          const past = rows.findIndex((x) => x.tier === probe(over, 1));
          const own = rows.indexOf(r);
          expect(at).toBeLessThanOrEqual(own);
          expect(past).toBeGreaterThan(own);
          checked += 2;
        }
        if (small || r.tier === 'Large standard') {
          expect(probe([5, 4, 0.5], W)).toBe(rows.indexOf(r) === 0 ? 'Small standard' : r.tier);
          expect(rows.findIndex((x) => x.tier === probe([5, 4, 0.5], W + 0.01))).toBeGreaterThan(
            rows.indexOf(r),
          );
          checked += 2;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(30);
  });

  test('every weight step of every standard table', () => {
    let checked = 0;
    for (const day of DAYS)
      for (const type of TYPES) {
        const rows = book.find('fulfilment', day, { product: type, group: 'standard' })?.rows ?? [];
        for (const r of rows) {
          const top = Number(r.upToOz);
          const flat: [number, number, number] =
            r.tier === 'Small standard' ? [5, 4, 0.5] : [5, 4, 1];
          for (const [price, band] of [
            ['9.99', 'under10'],
            ['10.00', 'from10to50'],
            ['50.00', 'from10to50'],
            ['50.01', 'over50'],
          ] as const) {
            const at = f.fulfilment(book, item(flat, top, type), f.micros(price), day);
            expect(at.weight).toBe(r.weight);
            if (!r.step) expect(at.fee).toBe(f.micros(String(r[band])));
            const over = f.fulfilment(book, item(flat, top + 0.01, type), f.micros(price), day);
            expect(over.weight).not.toBe(r.weight);
            checked += 2;
          }
        }
      }
    expect(checked).toBeGreaterThan(3000);
  });

  test('the low fee under $10 ends for five categories on 15 January 2027', () => {
    const five = [
      'Automotive and Powersports',
      'Compact Appliances',
      'Musical Instruments and AV Production',
      'Media - Books, DVD, Music, Software, Video',
      'Computers',
    ];
    for (const c of f.categories(book, '2027-01-15')) {
      expect(f.priceBand(book, c, f.micros('9.99'), '2027-01-14')).toBe('under10');
      expect(f.priceBand(book, c, f.micros('9.99'), '2027-01-15')).toBe(
        five.includes(c) ? 'from10to50' : 'under10',
      );
    }
  });

  test('commission brackets', () => {
    const fee = (c: string, p: string) =>
      f.referral(book, c, f.micros(p), '2027-01-15').fee / f.CENT;
    expect(fee('Baby Products', '10.00')).toBe(80);
    expect(fee('Baby Products', '10.01')).toBe(150);
    expect(fee('Clothing and Accessories', '15.00')).toBe(75);
    expect(fee('Clothing and Accessories', '15.01')).toBe(150);
    expect(fee('Clothing and Accessories', '20.00')).toBe(200);
    expect(fee('Clothing and Accessories', '20.01')).toBe(340);
    expect(fee('Grocery and Gourmet', '15.00')).toBe(120);
    expect(fee('Home and Kitchen', '1.00')).toBe(30);
    expect(fee('Lawn Mowers and Snow Throwers', '500.01')).toBe(4000);
  });

  test('storage before and after 1 February 2027', () => {
    const at = (age: number, day: string, category = 'Home and Kitchen') =>
      f.storageRate(book, { group: 'standard', category, dangerous: false }, age, day)
        .perCubicFoot / f.CENT;
    expect(at(100, '2027-01-31')).toBe(78);
    expect(at(100, '2027-02-01')).toBe(78);
    expect(at(181, '2027-01-31')).toBe(128);
    expect(at(181, '2027-02-01')).toBe(278);
    expect(at(181, '2027-02-01', 'Footwear')).toBe(178);
    expect(at(300, '2027-02-01')).toBe(668);
    expect(at(100, '2026-12-01')).toBe(240);
    expect(at(100, '2027-12-01')).toBe(240);
  });
});

describe('for any parcel', () => {
  const side = fc.double({ min: 0.1, max: 120, noNaN: true });
  const parcel = fc.record({
    sides: fc.tuple(side, side, side) as fc.Arbitrary<[number, number, number]>,
    ounces: fc.double({ min: 0.1, max: 3000, noNaN: true }),
  });
  test('there is a fee in whole cents, and the order of the sides doesn’t matter', async () => {
    await fc.assert(
      fc.property(
        parcel,
        fc.constantFrom(...DAYS),
        fc.constantFrom(...TYPES),
        fc.integer({ min: 100, max: 20000 }),
        (p, day, type, cents) => {
          const a = f.fulfilment(
            book,
            { parcel: p, category: 'Home and Kitchen', type },
            cents * f.CENT,
            day,
          );
          const [x, y, z] = p.sides;
          const b = f.fulfilment(
            book,
            { parcel: { ...p, sides: [z, x, y] }, category: 'Home and Kitchen', type },
            cents * f.CENT,
            day,
          );
          expect(a.total).toBe(b.total);
          expect(a.total % f.CENT).toBe(0);
          expect(a.fee).toBeGreaterThan(0);
        },
      ),
      { numRuns: 3000 },
    );
  });
  test('a heavier item of the same size never costs less within one row of the table', async () => {
    await fc.assert(
      fc.property(
        parcel,
        fc.double({ min: 0, max: 400, noNaN: true }),
        fc.constantFrom('2026-05-01', '2026-12-01'),
        (p, more, day) => {
          // At 50, 70 and 150 lb Amazon's own table starts the next row lower than the one before ended.
          const fee = (oz: number) => f.fulfilment(book, item(p.sides, oz), f.micros('20.00'), day);
          const [a, b] = [fee(p.ounces), fee(p.ounces + more)];
          const over = (x: { ounces: number }) => x.ounces > 2400;
          if (a.size.tier === b.size.tier && over(a.size) === over(b.size))
            expect(b.fee).toBeGreaterThanOrEqual(a.fee);
        },
      ),
      { numRuns: 2000 },
    );
  });
});
