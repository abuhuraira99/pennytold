import * as fc from 'fast-check';
import { usFees } from '@pennytold/fees';
import { SHOPS, daysBetween, live, makeBusiness, trulyLeft } from '@pennytold/worlds';
import { describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';
import { shopOf } from '../../../scripts/world-shop.ts';

const hollow = SHOPS[0]!.business;
const history = live(hollow);
const at = (wait: number) => shopOf(history, daysBetween(hollow.start, '2026-09-30') + wait);
const month = '2026-09';

describe('one month of a shop', () => {
  const { shop } = at(40);
  const list = e.results(shop, month);
  test('every shared bill is given out to the last fraction of a cent', () => {
    for (const bill of e.allBills(shop, month, e.dayNumber(shop.today))) {
      if (bill.exact) continue;
      expect(
        list.reduce((a, r) => a + (r.shares.find((s) => s.bill.id === bill.id)?.best ?? 0), 0),
      ).toBe(bill.cents * 10_000);
    }
  });
  test('the parts of a result are exactly its best estimate', () => {
    for (const r of list) {
      const printed = Object.values(r.printed).reduce((a: number, b) => a + (b ?? 0), 0);
      expect(
        printed -
          (r.goods ?? 0) +
          r.goodsBack -
          r.toCome -
          r.shares.reduce((a, s) => a + s.best, 0),
      ).toBe(r.left?.best);
      expect(r.left?.low).toBeLessThanOrEqual(r.left?.best ?? 0);
      expect(r.left?.high).toBeGreaterThanOrEqual(r.left?.best ?? 0);
    }
  });
  test('the truth lies inside the range of all three products', () => {
    for (const r of list) {
      const truth = trulyLeft(history.truth.get(month)!.get(r.sku)!) * 10_000;
      expect([r.sku, truth >= (r.left?.low ?? 0) && truth <= (r.left?.high ?? 0)]).toEqual([
        r.sku,
        true,
      ]);
    }
  });
  test('the same question gets the same answer', () => {
    expect(e.results(shop, month)).toEqual(list);
  });
  test('without a cost there is no result, only a question', () => {
    const none = e
      .results({ ...shop, batches: shop.batches.filter((b) => b.sku !== 'MUG') }, month)
      .find((r) => r.sku === 'MUG');
    expect(none).toMatchObject({ left: null, goods: null, verdict: 'cantTell' });
    expect(none?.cost.missing).toBe(none?.units);
  });
  test('knowing where the adverts went settles the lunch box', () => {
    const before = list.find((r) => r.sku === 'LUNCHBOX')!;
    expect(before.reasons.map((r) => r.id)).toContain('bill:Brand adverts');
    const truth = history.truth.get(month)!;
    const exact = new Map(
      [...truth].map(([s, t]) => [s, Math.round(t.shared['Brand adverts'] ?? 0)]),
    );
    const bills = shop.bills.map((b) =>
      b.name === 'Brand adverts' && b.month === month ? { ...b, exact } : b,
    );
    const after = e.results({ ...shop, bills }, month).find((r) => r.sku === 'LUNCHBOX')!;
    expect(after.verdict).toBe('loses');
    expect(
      (after.left!.high - after.left!.low) / (before.left!.high - before.left!.low),
    ).toBeLessThan(0.8);
  });
});

describe('a month that isn’t finished', () => {
  test('it gets more finished with time and says what is still coming', () => {
    const steps = [9, 20, 40, 70].map((w) => {
      const { shop } = at(w);
      return e.finished(shop, month, e.results(shop, month));
    });
    expect(steps.map((s) => s.share)).toEqual([...steps.map((s) => s.share)].sort());
    expect(steps[0]!.refundsToCome).toBeGreaterThan(20);
    expect(steps[0]!.billsToCome.map((b) => b.name)).toEqual(['Storage at Amazon']);
    // The newest payout file may be two weeks old by then, so a few can still be on their way.
    expect(steps[3]!.refundsToCome).toBeLessThan(4);
  });
});

describe('the oldest delivery is used up first', () => {
  const batch = (day: string, units: number | null, dollars: number): e.Batch => ({
    sku: 'A',
    day,
    units,
    goods: dollars * 1e6,
    freight: 0,
    duty: 0,
    prep: 0,
  });
  const sales = (list: [string, number][]): e.SalesDays => ({
    sold: new Map([['A', new Map(list.map(([d, n]) => [e.dayNumber(d), n]))]]),
    back: new Map(),
  });
  test('a month that uses two deliveries', () => {
    const c = e.costOfSales(
      [batch('2026-01-01', 10, 5), batch('2026-01-05', 100, 7)],
      sales([
        ['2026-01-10', 4],
        ['2026-02-03', 9],
      ]),
      'A',
      '2026-02',
    );
    // Four left in January, so six of the old ones and three of the new ones leave in February.
    expect(c.total).toBe((6 * 5 + 3 * 7) * 1e6);
    expect(c.missing).toBe(0);
  });
  test('without counts the newest delivery before the sale decides', () => {
    const c = e.costOfSales(
      [batch('2026-01-01', null, 5), batch('2026-02-10', null, 7)],
      sales([
        ['2026-02-03', 2],
        ['2026-02-20', 3],
      ]),
      'A',
      '2026-02',
    );
    expect(c.total).toBe((2 * 5 + 3 * 7) * 1e6);
  });
  test('no delivery at all is missing, not free', () => {
    expect(e.costOfSales([], sales([['2026-02-03', 2]]), 'A', '2026-02')).toMatchObject({
      total: 0,
      known: 0,
      missing: 2,
    });
  });
});

describe('where is my profit', () => {
  test('it adds up to the cent, for any business, month and payments', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.constantFrom('2026-05', '2026-07', '2026-08'),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 0, max: 900_000 }),
        fc.boolean(),
        (seed, m, stock, bills, gap) => {
          const b = makeBusiness(`cash-${seed}`);
          const { shop, ledger } = shopOf(live(b), 150);
          const first = b.products[0]!.sku;
          const s = gap ? { ...shop, batches: shop.batches.filter((x) => x.sku !== first) } : shop;
          const w = e.whereIsIt(ledger, e.results(s, m), m, 'USD', { stock, bills });
          expect(w.bank + w.steps.reduce((a, x) => a + x.cents, 0)).toBe(w.profit);
          // Rounding shares to cents may leave a few cents, never more, and it is shown.
          expect(
            Math.abs(w.steps.find((x) => x.id === 'rounding')?.cents ?? 0),
          ).toBeLessThanOrEqual(5);
        },
      ),
      { numRuns: 14 },
    );
  }, 120_000);
  test('held money arrives in a window after the seven days', () => {
    const [a] = e.arrivals([{ day: '2026-09-20', cents: 100 }], '2026-09-23');
    expect(a).toEqual({ cents: 100, from: '2026-10-08', to: '2026-10-12' });
  });
});

describe('before you decide', () => {
  const { shop } = at(40);
  const list = e.results(shop, month);
  const teapot = list.find((r) => r.sku === 'TEAPOT')!;
  test('dropping a product doesn’t stop the rent', () => {
    const d = e.dropping(teapot)!;
    const rent = teapot.shares.find((s) => s.bill.name === 'Workshop rent')!.best;
    expect(d.stays.map((s) => s.share.bill.name)).toEqual(['Workshop rent']);
    expect(d.change.best).toBe(-(teapot.left!.best + rent));
    expect(d.change.low).toBeLessThanOrEqual(d.change.best);
  });
  const item: e.PriceItem = {
    parcel: { sides: [9.2, 6.8, 6.1], ounces: 34 },
    category: 'Home and Kitchen',
    type: 'nonApparel',
    price: 38.99e6,
  };
  test('a dollar more is less than a dollar more', () => {
    const p = e.repricing(usFees, teapot, item, 39.99e6, '2026-09-15')!;
    expect(p.perSale).toBeGreaterThan(0.7e6);
    expect(p.perSale).toBeLessThan(0.86e6);
    expect(p.canLose).toBeGreaterThan(0);
    expect(p.reacting.low).toBeLessThan(p.reacting.best);
  });
  test('crossing $50 costs more in delivery', () => {
    const under = e.repricing(usFees, teapot, item, 50e6, '2026-09-15')!;
    const over = e.repricing(usFees, teapot, item, 50.01e6, '2026-09-15')!;
    expect(over.perSale).toBeLessThan(under.perSale);
  });
  test('a look back needs its days, and says whether the range held', () => {
    const d: e.Decision = {
      id: '1',
      sku: 'TEAPOT',
      name: 'Teapot',
      day: '2026-10-01',
      what: 'price',
      note: '',
      expected: { best: 100, low: 50, high: 200 },
      before: 1000,
    };
    const looks = e.lookBack(
      d,
      (n) => (n === 30 ? 1080 : n === 60 ? 1400 : null),
      (day, n) => e.dayText(e.dayNumber(day) + n),
    );
    expect(looks.map((l) => [l.due, l.happened, l.inside])).toEqual([
      ['2026-10-31', 80, true],
      ['2026-11-30', 400, false],
      ['2026-12-30', null, null],
    ]);
  });
});

describe('a number both sides can sign', () => {
  const { shop } = at(40);
  const list = e.results(shop, month);
  const terms = (o: Partial<e.Terms> = {}): e.Terms => ({
    version: 1,
    from: '2026-07',
    agreedOn: '2026-06-28',
    agency: 'Birch & Co',
    client: 'Hollow Pine',
    percent: '10',
    goods: true,
    bills: ['adverts', 'freight'],
    expectedReturns: true,
    withoutCost: 'wait',
    carryLoss: false,
    leastProfit: null,
    ...o,
  });
  test('the steps are whole cents and add up', () => {
    const f = e.agreedFee(terms({ percent: '12.5' }), month, list);
    expect(f.steps.reduce((a, s) => a + s.cents, 0)).toBe(f.profit);
    expect(f.steps.every((s) => Number.isInteger(s.cents))).toBe(true);
    expect(f.fee).toBe(Math.round(f.profit * 0.125));
  });
  test('an old month keeps the terms it had', () => {
    const all = [terms(), terms({ version: 2, from: '2026-09', percent: '15' })];
    expect(e.termsFor(all, '2026-08')?.version).toBe(1);
    expect(e.termsFor(all, '2026-09')?.version).toBe(2);
    expect(e.termsFor(all, '2026-06')).toBeNull();
  });
  test('a missing cost makes the fee wait, or is left out and named', () => {
    const holes = e.results(
      { ...shop, batches: shop.batches.filter((b) => b.sku !== 'MUG') },
      month,
    );
    expect(e.agreedFee(terms(), month, holes)).toMatchObject({ fee: 0, waitsFor: ['MUG'] });
    expect(e.agreedFee(terms({ withoutCost: 'leaveOut' }), month, holes)).toMatchObject({
      waitsFor: [],
      leftOut: ['MUG'],
    });
  });
  test('a loss is carried on only when that was agreed', () => {
    const f = e.agreedFee(terms({ carryLoss: true }), month, list, -10_000_00);
    expect(f.fee).toBe(0);
    expect(f.carriesOn).toBe(f.profit);
    expect(e.agreedFee(terms(), month, list, -10_000_00).fee).toBeGreaterThan(0);
  });
});

describe('into the books', () => {
  test('every entry balances, and the clearing account ends at zero', () => {
    const { ledger } = at(60);
    let clearing = 0;
    let lines = 0;
    for (const p of ledger.payouts) {
      const entries = e.entriesFor(ledger, p);
      for (const x of entries) {
        expect(e.balanced(x)).toBe(true);
        for (const l of x.lines) if (l.account === 'clearing') clearing += l.debit - l.credit;
        lines += x.lines.length;
      }
      if (p.start.slice(0, 7) !== p.end.slice(0, 7))
        expect(entries.filter((x) => x.what === 'sales').length).toBeLessThanOrEqual(2);
    }
    expect(clearing).toBe(0);
    expect(lines).toBeGreaterThan(50);
  });
  test('the files carry the same sums', () => {
    const { ledger } = at(60);
    const entries = ledger.payouts.flatMap((p) => e.entriesFor(ledger, p));
    const rows = e
      .quickBooksFile(entries)
      .trim()
      .split('\r\n')
      .slice(1)
      .map((r) => r.split(','));
    const sum = (i: number) => rows.reduce((a, r) => a + Math.round(Number(r[i] ?? 0) * 100), 0);
    expect(sum(3)).toBe(sum(4));
    const xero = e.xeroFile(entries).trim().split('\r\n').slice(1);
    expect(xero.length).toBe(rows.length);
  });
});

describe('sales that are still held back', () => {
  const shop = (days: readonly (readonly [string, number])[], paidUntil?: string) =>
    ({
      months: {
        pool: [],
        sales: {
          sold: new Map([['A', new Map(days.map(([d, n]) => [e.dayNumber(d), n]))]]),
          back: new Map(),
        },
      },
      products: new Map(),
      batches: [],
      bills: [
        {
          id: 'rent',
          name: 'Rent',
          month: '2026-11',
          cents: 60_000,
          keys: ['units'],
          stays: true,
          loose: 0.1,
        },
        {
          id: 'ads',
          name: 'Ads',
          month: '2026-11',
          cents: 30_000,
          keys: ['sales'],
          exact: new Map([['A', 30_000]]),
          stays: false,
          loose: 0,
          fromPayout: true,
        },
      ],
      today: '2026-12-02',
      paidUntil,
    }) as unknown as e.Shop;
  const every = (from: string, to: string, n: number) =>
    Array.from(
      { length: e.dayNumber(to) - e.dayNumber(from) + 1 },
      (_, i) => [e.dayText(e.dayNumber(from) + i), n] as const,
    );

  test('counts bills with the part that belongs to the sales in the files', () => {
    // Ten a day, and the last ten days of November are in no payout.
    const s = shop(every('2026-10-01', '2026-11-20', 10), '2026-12-01');
    const seen = e.seenSales(s, '2026-11');
    expect(seen.units).toBe(200);
    expect(seen.held).toBeCloseTo(100);
    expect(
      e
        .allBills(s, '2026-11', e.dayNumber('2026-12-02'))
        .map((b) => [b.cents, b.whole, b.exact?.get('A')]),
    ).toEqual([
      [40_000, 60_000, undefined],
      [20_000, 30_000, 20_000],
    ]);
  });
  test('takes the whole bill when every sale is there', () => {
    const s = shop(every('2026-10-01', '2026-11-30', 10), '2026-12-15');
    expect(e.seenSales(s, '2026-11')).toMatchObject({ held: 0, ofMonth: 1 });
  });
  test('does not call a slightly slower week held back', () => {
    const s = shop(
      [...every('2026-10-01', '2026-11-19', 10), ...every('2026-11-20', '2026-11-30', 9)],
      '2026-12-01',
    );
    expect(e.seenSales(s, '2026-11').held).toBe(0);
  });
  test('says nothing without a payout or without a month to compare with', () => {
    expect(e.seenSales(shop(every('2026-11-01', '2026-11-20', 10)), '2026-11').ofMonth).toBe(1);
    expect(
      e.seenSales(shop(every('2026-11-15', '2026-11-20', 10), '2026-12-01'), '2026-11').ofMonth,
    ).toBe(1);
  });
});
