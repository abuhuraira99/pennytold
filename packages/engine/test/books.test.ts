import * as fc from 'fast-check';
import {
  SHOPS,
  dice,
  live,
  payouts,
  settlementText,
  type WriteLine,
  type WritePayout,
} from '@pennytold/worlds';
import { describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';
import vocabulary from '../data/amazon-lines.json' with { type: 'json' };

const read = (texts: readonly string[], ledger = new e.Ledger()) => {
  const troubles: e.Trouble[] = [];
  for (const t of texts) {
    const r = new e.SettlementReader(ledger, 'file');
    r.push(t);
    r.end();
    troubles.push(...r.troubles);
  }
  return { ledger, troubles };
};

/** Every line type there is, and some that don't exist. */
const known = vocabulary.rules.flatMap((r) =>
  r.lines.map((line) => ({
    transaction: Array.isArray(r.transaction)
      ? (r.transaction[0] ?? '')
      : r.transaction === '*'
        ? 'other-transaction'
        : (r.transaction as string),
    type: Array.isArray(r.type)
      ? (r.type[0] ?? '')
      : r.type === '*'
        ? 'other-transaction'
        : (r.type as string),
    line: line === '*' ? 'Base fee' : line,
  })),
);
const strange = [
  { transaction: 'other-transaction', type: 'other-transaction', line: 'Carbon Offset Fee' },
  { transaction: 'Order', type: 'ItemFees', line: 'FBAMoonDeliveryFee' },
  { transaction: 'Adjustment', type: '', line: '' },
];
const line = (currencyDigits: number): fc.Arbitrary<WriteLine> =>
  fc
    .record({
      kind: fc.oneof(
        { weight: 9, arbitrary: fc.constantFrom(...known) },
        { weight: 1, arbitrary: fc.constantFrom(...strange) },
      ),
      cents: fc.oneof(
        fc.integer({ min: -999_999, max: 999_999 }),
        fc.integer({ min: -9, max: 9 }),
        fc.integer({ min: -900_000_000, max: 900_000_000 }),
      ),
      day: fc.integer({ min: 1, max: 28 }).map((d) => `2026-09-${String(d).padStart(2, '0')}`),
      order: fc.option(
        fc.integer({ min: 1, max: 60 }).map((n) => `111-0000000-${String(n).padStart(7, '0')}`),
        { nil: undefined },
      ),
      sku: fc.option(fc.constantFrom('A-1', 'B 2', 'Ünï-3', '0004'), { nil: undefined }),
      quantity: fc.option(fc.integer({ min: 1, max: 4 }), { nil: undefined }),
    })
    .map(({ kind, order, sku, quantity, ...x }) => ({
      ...kind,
      ...x,
      cents: currencyDigits === 0 ? Math.trunc(x.cents) : x.cents,
      ...(order ? { order } : {}),
      ...(sku ? { sku } : {}),
      ...(quantity ? { quantity } : {}),
    }));
const payout = fc.constantFrom('USD', 'EUR', 'GBP', 'JPY', 'CAD').chain((currency) =>
  fc.record({
    id: fc.integer({ min: 1, max: 1e9 }).map(String),
    start: fc.constant('2026-09-01'),
    end: fc.constant('2026-09-15'),
    deposit: fc.constant('2026-09-17'),
    currency: fc.constant(currency),
    lines: fc.array(line(currency === 'JPY' ? 0 : 2), { minLength: 1, maxLength: 40 }),
  }),
);
const write = (p: WritePayout, comma = p.currency === 'EUR') =>
  settlementText(p, { digits: e.minorDigits(p.currency), comma });

describe('to the penny', () => {
  test('10,000 payouts with every line type, five currencies and both decimal signs', async () => {
    await fc.assert(
      fc.property(payout, (p) => {
        const { ledger, troubles } = read([write(p)]);
        const got = ledger.payouts[0];
        const sum = p.lines.reduce((a, l) => a + l.cents, 0);
        expect(got?.stated).toBe(sum);
        expect(got?.sum).toBe(sum);
        expect(ledger.size).toBe(p.lines.length);
        expect(troubles).toEqual([]);
        const m = e.byMonth(ledger, p.currency);
        expect(e.unaccounted(ledger, m)).toBe(0);
        const odd = p.lines.filter((l) => strange.some((s) => s.line === l.line));
        expect(m.unknown.reduce((a, u) => a + u.lines, 0)).toBe(odd.length);
        expect(m.unknown.reduce((a, u) => a + u.cents, 0)).toBe(
          odd.reduce((a, l) => a + l.cents, 0),
        );
      }),
      { numRuns: 10_000 },
    );
  }, 120_000);

  test('the order of the lines never matters', async () => {
    await fc.assert(
      fc.property(payout, fc.integer(), (p, seed) => {
        const d = dice(String(seed));
        const shuffled = p.lines
          .map((l) => ({ l, k: d.next() }))
          .sort((a, b) => a.k - b.k)
          .map((x) => x.l);
        const flat = (x: WritePayout) => {
          const { ledger } = read([write(x)]);
          const m = e.byMonth(ledger, p.currency);
          const cells = [...m.cells].flatMap(([mo, row]) =>
            [...row.values()].map((c) => [
              mo,
              c.sku,
              c.units,
              c.returned,
              Object.entries(c.by).sort(),
            ]),
          );
          return JSON.stringify([
            cells.map((c) => JSON.stringify(c)).sort(),
            m.pool.map((x) => JSON.stringify([x.month, x.place, x.cents])).sort(),
            Object.entries(m.apart).sort(),
          ]);
        };
        expect(flat({ ...p, lines: shuffled })).toBe(flat(p));
      }),
      { numRuns: 400 },
    );
  });

  test('reading a file twice changes nothing', async () => {
    await fc.assert(
      fc.property(payout, (p) => {
        const once = read([write(p)]);
        const twice = read([write(p), write(p)]);
        expect(twice.ledger.size).toBe(once.ledger.size);
        expect(twice.ledger.payouts).toEqual(once.ledger.payouts);
        expect(twice.troubles).toEqual([{ what: 'alreadyRead', payout: p.id }]);
      }),
      { numRuns: 400 },
    );
  });

  test('a file that arrives in small pieces reads the same', () => {
    const [p] = payouts(live(SHOPS[0]!.business));
    const text = settlementText(p!);
    const whole = read([text]).ledger;
    for (const size of [1, 7, 100, 4096]) {
      const ledger = new e.Ledger();
      const r = new e.SettlementReader(ledger, 'file');
      for (let i = 0; i < Math.min(text.length, size === 1 ? 20_000 : Infinity); i += size)
        r.push(text.slice(i, i + size));
      r.end();
      if (size !== 1) expect(ledger.payouts[0]?.sum).toBe(whole.payouts[0]?.sum);
      expect(ledger.at(5)).toMatchObject({ amount: whole.at(5).amount, sku: whole.at(5).sku });
    }
  });
});

test('a whole business: every refund, fee and unit agrees with the truth', () => {
  const h = live(SHOPS[0]!.business);
  const { ledger, troubles } = read(payouts(h).map((p) => settlementText(p)));
  expect(troubles).toEqual([]);
  expect(e.missingDays(ledger.payouts)).toEqual([]);
  const m = e.byMonth(ledger, 'USD');
  expect(e.unaccounted(ledger, m)).toBe(0);
  for (const [month, row] of h.truth)
    for (const [sku, t] of row) {
      if (t.units === 0) continue;
      const c = m.cells.get(month)?.get(sku);
      expect([sku, month, c?.units, c?.returned]).toEqual([sku, month, t.units, t.returned]);
      expect(c?.by.price).toBe(t.revenue);
      expect(-(c?.by.refund ?? 0)).toBe(t.refunds);
      expect(-(c?.by.commission ?? 0) - (c?.by.kept ?? 0)).toBe(t.commission);
      expect(-(c?.by.delivery ?? 0)).toBe(t.delivery);
    }
  const lines = e.linesBehind(ledger, m, 'LUNCHBOX', '2026-09', 'refund');
  expect(lines.reduce((a, l) => a + l.amount, 0)).toBe(
    m.cells.get('2026-09')?.get('LUNCHBOX')?.by.refund,
  );
});

describe('damaged files are noticed', () => {
  const [p] = payouts(live(SHOPS[0]!.business)).slice(3);
  const text = settlementText(p!);
  const rows = text.split('\r\n');
  const what = (t: string) => read([t]).troubles.map((x) => x.what);
  test('a missing line', () => {
    const t = read([[...rows.slice(0, 50), ...rows.slice(51)].join('\r\n')]).troubles;
    expect(t.map((x) => x.what)).toEqual(['doesNotMatch']);
  });
  test('lines that came twice, and that they explain the difference', () => {
    const t = read([
      [...rows.slice(0, 80), ...rows.slice(40, 80), ...rows.slice(80)].join('\r\n'),
    ]).troubles;
    expect(t.find((x) => x.what === 'doubled')).toMatchObject({ settles: true });
  });
  test('a file cut off in the middle', () => {
    expect(what(text.slice(0, text.length * 0.6))).toContain('doesNotMatch');
  });
  test('a renamed column', () => {
    expect(what(text.replace('amount-description', 'fee-name'))).toEqual(['missingColumns']);
  });
  test('one date column is enough, none is not', () => {
    const one = text.replace('posted-date\t', 'value\t');
    expect(what(one)).toEqual([]);
    expect(what(one.replace('posted-date-time', 'when'))).toEqual(['missingColumns']);
  });
  test('decimal commas are read, and mixing them is reported', () => {
    expect(what(settlementText(p!, { comma: true }))).toEqual([]);
    const mixed = settlementText(p!, { comma: true }).split('\r\n');
    mixed[60] = (mixed[60] ?? '').replace(/\t(-?\d+),(\d\d)\t/, '\t$1.$2\t');
    expect(what(mixed.join('\r\n'))).toContain('mixedDecimals');
  });
  test('a word where money should be', () => {
    const bad = [...rows];
    bad[30] = (bad[30] ?? '').replace(/\t-?\d+\.\d\d\t/, '\tn/a\t');
    expect(what(bad.join('\r\n'))).toEqual(['badAmount', 'doesNotMatch']);
  });
  test('missing weeks between two payouts', () => {
    const all = payouts(live(SHOPS[0]!.business));
    const { ledger } = read([all[1]!, all[2]!, all[4]!].map((x) => settlementText(x)));
    expect(e.missingDays(ledger.payouts)).toEqual([
      { what: 'gap', from: all[2]!.end, to: all[4]!.start },
    ]);
  });
  test('two currencies are never added up', () => {
    const { ledger } = read([text, settlementText({ ...p!, id: '77', currency: 'CAD' })]);
    const usd = e.byMonth(ledger, 'USD');
    expect(e.unaccounted(ledger, usd)).toBe(0);
    expect(
      [...usd.cells.values()].flatMap((r) => [...r.values()]).reduce((a, c) => a + c.units, 0),
    ).toBe(p!.lines.filter((l) => l.transaction === 'Order' && l.line === 'Principal').length);
  });
});

test('amounts are read digit by digit', () => {
  const at = (s: string, d: 'point' | 'comma' | null = null, digits = 2) =>
    e.toMinor(s, digits, d)?.amount ?? null;
  expect(at('0.29')).toBe(29);
  expect(at('-1,234.56')).toBe(-123456);
  expect(at('1.234,56')).toBe(123456);
  expect(at('95,00')).toBe(9500);
  expect(at('12.3')).toBe(1230);
  expect(at('12.345')).toBe(1234500);
  expect(at('12.345', 'point')).toBeNull();
  expect(at('1,234')).toBe(123400);
  expect(at('(4.50)')).toBe(-450);
  expect(at('4503599627370.49')).toBe(450359962737049);
  expect(at('1e5')).toBeNull();
  expect(at('')).toBeNull();
  expect(at('500', null, 0)).toBe(500);
});
