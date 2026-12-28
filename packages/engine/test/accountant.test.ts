import { usFees } from '@pennytold/fees';
import { live, odd, oddFiles, sampleFiles, SHOPS, daysBetween } from '@pennytold/worlds';
import { beforeAll, expect, test } from 'vitest';
import * as e from '../src/index.ts';

/** What an accountant proved wrong once. Each of these was on a screen. */
const text = new TextEncoder();
const files = (id: string) => {
  const b = SHOPS.find((x) => x.business.id === id)!.business;
  const h = odd(id, live(b));
  return { h, list: oddFiles(id, sampleFiles(h, daysBetween(b.start, '2026-12-10'))) };
};
let book: e.ClientBook;
beforeAll(async () => {
  book = new e.ClientBook(usFees);
  for (const f of files('quiet-fox').list) await book.add(f.name, text.encode(f.text));
});

test('a missing payout makes every month it touches unfinished', () => {
  const { shop } = book.shop();
  const gap = book.gaps().find((g) => g.what === 'gap')!;
  expect(gap).toBeDefined();
  expect(e.missingIn(shop, '2026-09')).toHaveLength(1);
  expect(e.missingIn(shop, '2026-11')).toHaveLength(0);
  const list = book.results('2026-09');
  const done = e.finished(shop, '2026-09', list);
  const l = e.letter({
    month: '2026-09',
    results: list,
    names: new Map(),
    now: e.snapshot(list, '2026-09', shop.today),
    last: e.snapshot(book.results('2026-08'), '2026-08', shop.today),
    finished: done,
    fee: null,
    question: () => 'Which?',
  });
  expect(l.moved).toBeNull();
  expect(l.questions).toEqual([]);
  expect(l.headline.map((p) => (typeof p === 'string' ? p : '')).join('')).toContain('so far');
  expect(l.paragraphs.flat().join(' ')).toContain('isn’t in our files');
  // And the month after it isn't compared with it.
  const oct = book.results('2026-10');
  const next = e.letter({
    month: '2026-10',
    results: oct,
    names: new Map(),
    now: e.snapshot(oct, '2026-10', shop.today),
    last: e.snapshot(list, '2026-09', shop.today),
    lastMissing: true,
    finished: { ...e.finished(shop, '2026-10', oct), missing: [] },
    fee: null,
    question: () => null,
  });
  expect(next.moved).toBeNull();
});

const terms = (v: Partial<e.Terms>): e.Terms => ({
  version: 1,
  from: '2026-08',
  agreedOn: '2026-08-01',
  agency: 'North Quay',
  client: 'Quiet Fox',
  percent: '12.5',
  goods: true,
  bills: [],
  expectedReturns: true,
  withoutCost: 'wait',
  carryLoss: false,
  leastProfit: null,
  ...v,
});
test('a month whose fee was sent keeps its agreement', () => {
  const all = [terms({}), terms({ version: 2, percent: '20' })];
  const billed = { '2026-08': { version: 1, fee: 100, on: '2026-09-02', settled: {} } };
  expect(e.termsFor(all, '2026-08', billed)?.percent).toBe('12.5');
  expect(e.termsFor(all, '2026-09', billed)?.percent).toBe('20');
});
test('the fee waits for a missing payout, and settles nothing meanwhile', () => {
  const list = book.results('2026-08');
  const now = e.agreedFee(terms({}), '2026-08', list);
  expect(now.fee).toBeGreaterThan(0);
  expect(e.agreedFee(terms({}), '2026-08', list, 0, true)).toMatchObject({
    fee: 0,
    payoutMissing: true,
    profit: now.profit,
  });
  const billed = { '2026-08': { fee: now.fee, on: '2026-09-02', settled: {} } };
  expect(e.corrections(billed, '2026-09', () => null)).toEqual([]);
});
test('goods that came back stand on a line of their own in the fee', () => {
  const list = book.results('2026-08');
  const steps = e.agreedFee(terms({}), '2026-08', list).steps;
  const at = (id: string) => steps.find((s) => s.id === id)?.cents ?? 0;
  const sum = (f: (r: e.Result) => number) =>
    Math.round(list.reduce((a, r) => a + f(r), 0) / 10_000);
  expect(at('goods')).toBe(-sum((r) => r.goods ?? 0));
  expect(at('goodsBack')).toBe(sum((r) => r.goodsBack));
  expect(at('goodsBack')).toBeGreaterThan(0);
  expect(e.sentences(terms({}), String).join(' ')).toContain('sold again are added back');
});

test('an amount means the same however it is typed', () => {
  expect(
    ['12,50', '12.50', '1,234', '1.234,56', '1,234.56', '$ 1 234.5', '1.234.567', '0'].map(e.typed),
  ).toEqual([12.5, 12.5, 1234, 1234.56, 1234.56, 1234.5, 1234567, 0]);
  expect(['', 'abc', '-5', '(5)', '1,23,4', '12.', '1e6', '99999999999'].map(e.typed)).toEqual([
    null,
    null,
    null,
    null,
    null,
    12,
    null,
    null,
  ]);
});

test('a product without a cost changes nothing that is said about the others', async () => {
  const b = new e.ClientBook(usFees);
  for (const f of files('second-kettle').list) await b.add(f.name, text.encode(f.text));
  const list = b.results('2026-10');
  const without = list.filter((r) => r.left === null);
  expect(without.length).toBeGreaterThan(0);
  const known = list.filter((r) => r.left !== null);
  expect(e.salesOf(list)).toBe(e.salesOf(known));
  const { shop } = b.shop();
  const done = e.finished(shop, '2026-10', list);
  expect(done.toCome).toBe(known.reduce((a, r) => a + r.toCome, 0));
});

test('the letter never says more about a loss than the count does', () => {
  const { shop } = book.shop();
  for (const month of ['2026-08', '2026-10', '2026-11']) {
    const list = book.results(month);
    const l = e.letter({
      month,
      results: list,
      names: new Map(list.map((r) => [r.sku, r.sku])),
      now: e.snapshot(list, month, shop.today),
      last: null,
      finished: { ...e.finished(shop, month, list), missing: [] },
      fee: null,
      question: () => null,
    });
    const said = l.paragraphs.map((p) => p.map((x) => (typeof x === 'string' ? x : '')).join(''));
    for (const r of list) {
      const o = e.odds(r);
      if (o === null || o < 0.4 || o > 0.6 || (r.left?.best ?? 0) >= 0) continue;
      const p = said.filter((s) => s.includes(r.sku.toLowerCase()) && s.includes('lost money'));
      expect(p).toEqual([]);
    }
  }
});
