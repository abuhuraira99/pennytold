import { expect, test } from 'vitest';
import { all } from '../../../scripts/build-shops.ts';
import written from '../src/show/shops.json' with { type: 'json' };

test('the written shops are what the engine works out today', () => {
  expect(JSON.parse(JSON.stringify(all()))).toEqual(written);
});
test('every sale adds up to its price', () => {
  for (const s of written)
    for (const p of s.products)
      expect(p.parts.reduce((a, x) => a + x.cents, 0) + p.left).toBe(p.price);
});
