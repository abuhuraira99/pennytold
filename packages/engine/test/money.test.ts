import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { shareOut, showTogether } from '../src/index.ts';

describe('splitting a bill', () => {
  test('the parts are exactly the bill, whatever the weights', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: -1e12, max: 1e12 }),
        fc.array(fc.double({ min: 0, max: 1e9, noNaN: true }), { minLength: 1, maxLength: 60 }),
        (bill, weights) => {
          const parts = shareOut(bill, weights);
          if (weights.every((w) => w === 0)) {
            expect(parts).toEqual(bill === 0 ? weights : null);
            return;
          }
          expect(parts?.reduce((a, b) => a + b, 0)).toBe(bill);
          parts?.forEach((p, i) => {
            if (weights[i] === 0) expect(p).toBe(0);
          });
        },
      ),
      { numRuns: 5000 },
    );
  });
  test('a weight next to nothing is still a weight', () => {
    expect(shareOut(1, [0, 5e-324])).toEqual([0, 1]);
  });
  test('the odd penny goes to the largest remainder, then to the first', () => {
    expect(shareOut(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(shareOut(101, [1, 1, 1])).toEqual([34, 34, 33]);
    expect(shareOut(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(shareOut(5, [0, 0])).toBeNull();
  });
});

test('printed parts add up to the printed total', async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.integer({ min: -1e10, max: 1e10 }), { minLength: 1, maxLength: 12 }),
      (parts) => {
        const shown = showTogether(parts);
        expect(shown.parts.reduce((a, b) => a + b, 0)).toBe(shown.total);
        shown.parts.forEach((c, i) =>
          expect(Math.abs(c * 10_000 - (parts[i] ?? 0))).toBeLessThanOrEqual(10_001),
        );
      },
    ),
    { numRuns: 5000 },
  );
});
