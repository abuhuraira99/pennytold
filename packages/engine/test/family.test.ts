import { SHOPS, daysBetween, live } from '@pennytold/worlds';
import { expect, test } from 'vitest';
import * as e from '../src/index.ts';
import { shopOf } from '../../../scripts/world-shop.ts';

test('a cost history, with one delivery paid in another currency', () => {
  const r = e.readBatches(
    e.table(
      'sku,day,units,goods,freight,duty,prep,currency,rate\nLUNCHBOX,2026-06-20,924,5.20,1.10,0.26,,USD,\nLUNCHBOX,2026-07-19,641,46.80,1.10,0.35,0.05,CNY,0.1391\nX,someday,1,2,,,,,\nY,2026-07-01,1,3,,,,EUR,\nZ,2026-07-01,1,free,,,,,\n',
    ),
  )!;
  expect(r.batches[0]).toMatchObject({ day: '2026-06-20', units: 924, goods: 5_200_000, prep: 0 });
  expect(r.batches[1]?.goods).toBe(6_509_880);
  expect(r.batches[1]?.paid).toEqual({
    currency: 'CNY',
    each: 46_800_000,
    rate: 0.1391,
    on: '2026-07-19',
  });
  expect(r.refused.map((x) => [x.line, x.why])).toEqual([
    [4, 'badDay'],
    [5, 'noRate'],
    [6, 'badAmount'],
  ]);
});
test('advertising by product adds up lines of one month', () => {
  const r = e.readAds(
    e.table('month,sku,spend\n2026-09,A,10.10\n2026-09,A,0.05\n2026-10,A,3\nSeptember,A,3\n'),
  )!;
  expect(r.ads.get('2026-09')?.get('A')).toBe(1015);
  expect(r.refused).toHaveLength(1);
});
test('the files for the other tools', () => {
  const b = SHOPS[0]!.business;
  const { shop } = shopOf(live(b), daysBetween(b.start, '2026-11-10'));
  const list = e.results(shop, '2026-09');
  const limit = e.table(e.adLimitFile(list));
  expect(limit[0]).toEqual(['month', 'sku', 'most_per_sale', 'low']);
  expect(limit).toHaveLength(4);
  expect(Number(limit[1]?.[2])).toBeGreaterThanOrEqual(Number(limit[1]?.[3]));
  const sup = e.table(e.supplierFile(list, (s) => (s === 'MUG' ? null : 'Merrow, Ltd')));
  expect(sup).toHaveLength(3);
  expect(sup[1]?.[1]).toBe('Merrow, Ltd');
});
