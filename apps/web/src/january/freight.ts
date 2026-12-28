import type { Sale } from '@pennytold/engine/january';
import { showTogether } from '@pennytold/engine/money';
import type { Load } from '../harbour/ship.ts';
import { cents } from '../words.ts';

/** The parts of a sale as freight, in whole cents that add up. */
export function freight(s: Sale): { loads: Load[]; left: number } {
  const parts = [
    ['maker', 'measured', s.maker ?? 0],
    ['commission', 'measured', s.commission],
    ['delivery', 'measured', s.delivery.total],
    ['adverts', 'measured', s.adverts],
    ['shelf', s.shelfSurety === 'assumed' ? 'assumed' : 'shared', s.shelf],
    ['returns', 'assumed', s.returns],
  ] as const;
  const shown = showTogether([...parts.map((p) => p[2]), s.left ?? 0]);
  const loads = parts
    .map(([id, kind], i) => ({ id, kind, cents: Math.max(0, shown.parts[i] ?? 0) }))
    .filter((l) => l.cents > 0);
  return { loads, left: cents(s.price) - loads.reduce((a, l) => a + l.cents, 0) };
}
