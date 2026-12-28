import { SHOPS, daysBetween, live } from '@pennytold/worlds';
import { describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';
import { shopOf } from '../../../scripts/world-shop.ts';

const b = SHOPS[0]!.business;
const h = live(b);
const at = (month: string, day: string) => {
  const { shop } = shopOf(h, daysBetween(b.start, day));
  const list = e.results(shop, month);
  return { shop, list, snap: e.snapshot(list, month, day), done: e.finished(shop, month, list) };
};
const best = (list: readonly e.Result[]) =>
  list.reduce((a, r) => a + (r.left?.best ?? 0), 0) / 10_000;

describe('figures never move without a reason', () => {
  const early = at('2026-08', '2026-09-10');
  const late = at('2026-08', '2026-11-20');
  test('a snapshot is the sum of the results', () => {
    expect(Math.abs(early.snap.profit - best(early.list))).toBeLessThanOrEqual(3);
  });
  test('the pieces are exactly the difference', () => {
    const m = e.whatMoved(early.snap, late.snap);
    expect(m.pieces.reduce((a, p) => a + p.cents, 0)).toBe(m.by);
    expect(m.refundsArrived).toBeGreaterThan(20);
  });
});

test('the letter only says what the figures say', () => {
  const aug = at('2026-08', '2026-10-10');
  const sep = at('2026-09', '2026-10-28');
  const l = e.letter({
    month: '2026-09',
    results: sep.list,
    names: new Map(b.products.map((p) => [p.sku, p.name])),
    now: sep.snap,
    last: aug.snap,
    finished: sep.done,
    fee: null,
    question: () => 'count what came back.',
  });
  const text = l.paragraphs
    .map((p) =>
      p.map((x) => (typeof x === 'string' ? x : `$${(x.money / 100).toFixed(2)}`)).join(''),
    )
    .join('\n');
  expect(text).toContain(`${sep.snap.units.toLocaleString('en-US')} items`);
  expect(text).toMatch(/About \d+% of the late costs of September are in/);
  expect(l.moved?.rows.reduce((a, r) => a + r.cents, 0)).toBe(sep.snap.profit - aug.snap.profit);
  expect(l.products.map((p) => p.total)).toEqual(
    [...l.products.map((p) => p.total)].sort((a, z) => z - a),
  );
  expect(text).not.toMatch(/undefined|NaN|null/);
});

test('a month with sales that are still held back is not compared with a whole one', () => {
  const aug = at('2026-08', '2026-10-10');
  const sep = at('2026-09', '2026-10-05');
  expect(sep.done.held).toBeGreaterThan(50);
  const l = e.letter({
    month: '2026-09',
    results: sep.list,
    names: new Map(),
    now: sep.snap,
    last: aug.snap,
    finished: sep.done,
    fee: null,
    question: () => null,
  });
  expect(l.moved).toBeNull();
  expect(l.headline.map((p) => (typeof p === 'string' ? p : '')).join('')).toContain(
    'September so far',
  );
  expect(l.paragraphs.flat().join(' ')).toMatch(/About \d+ sales of September aren’t in here yet/);
});
