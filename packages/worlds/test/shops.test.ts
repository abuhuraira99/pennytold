import { describe, expect, test } from 'vitest';
import { SHOPS, inHand, live, trulyLeft, usualWay } from '../src/index.ts';

describe('the shops of the showpiece', () => {
  for (const s of SHOPS) {
    const b = s.business;
    const h = live(b);
    const later = (sku: string) =>
      inHand(b, h, live(b, { drop: [{ sku, day: s.tonight }] }), s.tonight, b.days);
    const best = [...b.products].sort((x, y) => later(y.sku) - later(x.sku))[0]!;
    const september = usualWay(h, 62, 92);
    const looksWorst = [...september].sort((x, y) => x.profit - y.profit)[0]!;
    const honest = s.trap.startsWith('none');

    test(`${b.owner}: ${s.trap}`, () => {
      expect(looksWorst.sku === best.sku).toBe(honest);
      // What really has to go loses money on a sale in September, and the others don't.
      for (const p of b.products) {
        const t = h.truth.get('2026-09')!.get(p.sku)!;
        expect([p.sku, trulyLeft(t) < 0]).toEqual([p.sku, p.sku === best.sku]);
      }
      // The right choice has to matter, or nobody would feel it.
      expect(later(best.sku) - later(looksWorst.sku)).toBeGreaterThanOrEqual(honest ? 0 : 120_000);
      expect(later(best.sku)).toBeGreaterThan(0);
    });
  }
  test('some shops are honest, so nobody learns a trick', () => {
    expect(SHOPS.filter((s) => s.trap.startsWith('none')).length).toBeGreaterThanOrEqual(2);
  });
});
