import { usFees } from '@pennytold/fees';
import { describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';

/** Small files, one trap each. All of them once lost, doubled or misplaced a penny. */
const HEAD =
  'settlement-id\tsettlement-start-date\tsettlement-end-date\tdeposit-date\ttotal-amount\tcurrency\ttransaction-type\torder-id\tamount-type\tamount-description\tamount\tposted-date\tsku\tquantity-purchased';
type L = [
  transaction: string,
  type: string,
  line: string,
  amount: number,
  day: string,
  sku?: string,
  order?: string,
  quantity?: number,
];
const sale = (amount: number, day: string, sku = 'A', order = `o${day}${sku}`, n = 1): L => [
  'Order',
  'ItemPrice',
  'Principal',
  amount,
  day,
  sku,
  order,
  n,
];
const refund = (amount: number, day: string, sku: string, order: string): L => [
  'Refund',
  'ItemPrice',
  'Principal',
  -amount,
  day,
  sku,
  order,
];
let id = 100;
function payout(
  lines: L[],
  o: { stated?: number; currency?: string; from?: string; to?: string } = {},
): string {
  const n = String(id++);
  const sum = lines.reduce((a, l) => a + Math.round(l[3] * 100), 0) / 100;
  const from = o.from ?? '2026-09-01';
  const to = o.to ?? '2026-12-31';
  return [
    HEAD,
    [
      n,
      from,
      to,
      to,
      (o.stated ?? sum).toFixed(2),
      o.currency ?? 'USD',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ].join('\t'),
    ...lines.map(([t, a, d, c, day, sku = '', order = '', q]) =>
      [n, '', '', '', '', '', t, order, a, d, c.toFixed(2), day, sku, q ?? ''].join('\t'),
    ),
  ].join('\r\n');
}
const bytes = (s: string) => new TextEncoder().encode(s);
async function client(
  files: Record<string, string>,
  settings: Partial<e.Settings> = {},
): Promise<e.ClientBook> {
  const b = new e.ClientBook(usFees, { ...e.NO_SETTINGS, ...settings });
  for (const [n, t] of Object.entries(files)) await b.add(n, bytes(t));
  return b;
}
/** What the month left, without the few cents of returns that are still expected. */
const left = (b: e.ClientBook, month: string) => {
  const list = b.results(month);
  const toCome = list.reduce((a, r) => a + r.toCome, 0);
  return Math.round((e.together(list).best + toCome) / 10_000) / 100;
};
const costs = (o: Record<string, number>) => ({
  costs: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * 1e6])),
});
const free = costs({ A: 0, B: 0, NEW: 0 });

describe('nothing that was charged gets lost', () => {
  test.each([
    [
      'a fee without a product',
      ['other-transaction', 'other-transaction', 'Low-inventory-level fee', -50] as const,
      50,
    ],
    [
      'money paid back without a product',
      ['other-transaction', 'FBA Inventory Reimbursement', 'WAREHOUSE_LOST', 75] as const,
      175,
    ],
    [
      'a storage credit',
      ['other-transaction', 'other-transaction', 'Storage Fee', 30] as const,
      130,
    ],
  ])('%s changes the month', async (_, [t, a, d, c], want) => {
    const b = await client(
      { 'p.txt': payout([sale(100, '2026-10-10'), [t, a, d, c, '2026-10-25']]) },
      free,
    );
    expect(b.shop().shop.months.unknown).toEqual([]);
    expect(left(b, '2026-10')).toBeCloseTo(want, 2);
  });
  test('a line that somebody explains is counted from then on', async () => {
    const files = {
      'p.txt': payout([
        sale(1000, '2026-10-10'),
        ['other-transaction', 'other-transaction', 'Cosmic Fee', -400, '2026-10-11'],
      ]),
    };
    expect(left(await client(files, free), '2026-10')).toBe(1000);
    const said = await client(files, {
      ...free,
      understood: { 'other-transaction|other-transaction|Cosmic Fee': 'commission' },
    });
    expect(left(said, '2026-10')).toBe(600);
  });
  test('adverts of a report count, whatever it calls the product', async () => {
    const p = payout([
      sale(100, '2026-10-10'),
      sale(100, '2026-09-10', 'B'),
      ['ServiceFee', 'Cost of Advertising', 'TransactionTotalAmount', -60, '2026-10-20'],
    ]);
    for (const name of ['A', 'a', 'B', 'SOMEBODY-ELSE']) {
      const b = await client(
        { 'p.txt': p, 'ads.csv': `month,sku,spend\n2026-10,${name},60\n` },
        free,
      );
      expect([name, left(b, '2026-10')]).toEqual([name, 40]);
      expect(b.strangers).toHaveLength(name === 'SOMEBODY-ELSE' ? 1 : 0);
    }
  });
  test('a month without a sale still has its bills', async () => {
    const rent: e.OwnBill = {
      id: 'rent',
      name: 'Rent',
      cents: 30_000,
      from: '2026-09',
      to: null,
      keys: ['units'],
      stays: true,
      trust: 'known',
    };
    const b = await client(
      {
        'p.txt': payout([
          sale(500, '2026-09-10'),
          ['other-transaction', 'other-transaction', 'Subscription Fee', -39.99, '2026-10-02'],
          sale(500, '2026-11-10'),
        ]),
      },
      { ...free, bills: [rent] },
    );
    expect(b.months()).toEqual(expect.arrayContaining(['2026-09', '2026-10', '2026-11']));
    expect(left(b, '2026-10')).toBe(-339.99);
    expect(b.results('2026-10').map((r) => r.sku)).toEqual([e.THE_SHOP]);
  });
});

describe('sales and returns', () => {
  test('an order shipped in two parts over the end of a month keeps both costs', async () => {
    const b = await client(
      { 'p.txt': payout([sale(25, '2026-09-30', 'A', 'o1'), sale(25, '2026-10-02', 'A', 'o1')]) },
      costs({ A: 10 }),
    );
    expect(left(b, '2026-09')).toBe(30);
  });
  test('a small amount given back is not a returned unit', async () => {
    const two = [sale(100, '2026-09-05', 'A', 'o1'), sale(100, '2026-09-06', 'A', 'o2')];
    const b = await client(
      { 'p.txt': payout([...two, refund(5, '2026-09-09', 'A', 'o1')]) },
      costs({ A: 60 }),
    );
    const [r] = b.results('2026-09');
    expect(r?.returns.arrived).toBe(0);
    expect(r?.goodsBack).toBe(0);
  });
  test('all units of an order came back, although the line has no quantity', async () => {
    const b = await client(
      {
        'p.txt': payout([
          sale(300, '2026-09-05', 'A', 'o1', 3),
          refund(300, '2026-09-20', 'A', 'o1'),
        ]),
      },
      costs({ A: 60 }),
    );
    expect(b.results('2026-09')[0]?.returns.arrived).toBe(3);
  });
});

describe('sheets', () => {
  const p = payout([...Array.from({ length: 10 }, (_, i) => sale(100, `2026-09-${10 + i}`))]);
  test('deliveries of two files are added, in any order', async () => {
    const head = 'sku,day,units,goods\n';
    const [a, z] = [`${head}A,2026-08-01,5,10\n`, `${head}A,2026-09-12,20,40\n`];
    expect(left(await client({ 'p.txt': p, 'a.csv': a, 'z.csv': z }), '2026-09')).toBe(750);
    expect(left(await client({ 'p.txt': p, 'z.csv': z, 'a.csv': a }), '2026-09')).toBe(750);
  });
  test('the same delivery again with another price is a correction, and is said', async () => {
    const b = await client({ 'p.txt': p, 'a.csv': 'sku,day,units,goods\nA,2026-08-01,50,10\n' });
    const r = await b.add('b.csv', bytes('sku,day,units,goods\nA,2026-08-01,50,20\n'));
    expect(r.troubles).toMatchObject([{ what: 'replaced', count: 1 }]);
    expect(left(b, '2026-09')).toBe(800);
  });
  test('a title above the deliveries is fine', () => {
    expect(
      e.readBatches([
        ['Our deliveries'],
        ['sku', 'day', 'units', 'goods'],
        ['A', '2026-08-01', '5', '10'],
      ])?.batches,
    ).toHaveLength(1);
  });
  test('a rate of 0,139 is never 139', () => {
    const r = e.readBatches([
      ['sku', 'day', 'units', 'goods', 'currency', 'rate'],
      ['A', '2026-08-01', '5', '46.80', 'CNY', '0,139'],
    ]);
    expect(r?.batches).toEqual([]);
    expect(r?.refused).toMatchObject([{ why: 'noRate' }]);
    expect(e.toMinor('0.005', 2, null)).toBeNull();
  });
});

describe('exports that overlap', () => {
  const head =
    'Type,Transaction creation date,Order number,Custom label,Quantity,Item subtotal,Shipping and handling,Seller collected tax,eBay collected tax,Final Value Fee - fixed,Final Value Fee - variable,Regulatory operating fee,Net amount,Payout currency,Payout date,Payout ID,Description';
  const row = (o: string, day: string, amount: string, payoutId: string) =>
    `Order,${day},${o},A,1,${amount},,,,,,,${amount},USD,${payoutId === '--' ? '--' : '"Oct 7, 2026"'},${payoutId},`;
  const sold = (b: e.ClientBook) =>
    [...b.shop().shop.months.cells.values()].reduce((a, m) => a + (m.get('A')?.units ?? 0), 0);
  test('a sale that waited for its payout is counted once', async () => {
    const b = await client({
      'sep.csv': `${head}\n${row('1', '"Sep 28, 2026"', '90.00', '--')}\n`,
      'oct.csv': `${head}\n${row('1', '"Sep 28, 2026"', '90.00', 'P7')}\n${row('2', '"Oct 3, 2026"', '63.00', 'P7')}\n`,
    });
    expect(sold(b)).toBe(2);
    expect(b.ledger.payouts.find((x) => x.id === 'P7')).toMatchObject({ sum: 15_300, lines: 2 });
    expect(b.ledger.payouts.find((x) => x.id !== 'P7')?.sum).toBe(0);
  });
  test('a payout that is cut in two by the dates of two exports is whole', async () => {
    const b = await client({
      'sep.csv': `${head}\n${row('1', '"Sep 28, 2026"', '90.00', 'P8')}\n`,
      'oct.csv': `${head}\n${row('2', '"Oct 3, 2026"', '63.00', 'P8')}\n`,
    });
    expect(b.ledger.payouts).toHaveLength(1);
    expect(b.ledger.payouts[0]?.sum).toBe(15_300);
  });
});

describe('the agreed fee', () => {
  const terms: e.Terms = {
    version: 1,
    from: '2026-01',
    agreedOn: '2026-01-01',
    agency: 'N',
    client: 'C',
    percent: '10',
    goods: true,
    bills: ['adverts'],
    expectedReturns: false,
    withoutCost: 'wait',
    carryLoss: false,
    leastProfit: null,
  };
  test('stays the same when an advert report splits the bill', async () => {
    const p = payout([
      sale(1000, '2026-10-10'),
      ['ServiceFee', 'Cost of Advertising', 'TransactionTotalAmount', -500, '2026-10-20'],
    ]);
    const one = e.agreedFee(
      terms,
      '2026-10',
      (await client({ 'p.txt': p }, free)).results('2026-10'),
    );
    const two = e.agreedFee(
      terms,
      '2026-10',
      (await client({ 'p.txt': p, 'a.csv': 'month,sku,spend\n2026-10,A,300\n' }, free)).results(
        '2026-10',
      ),
    );
    expect([one.fee, two.fee]).toEqual([5000, 5000]);
  });
  test('a change after the fee was sent is settled once', () => {
    const now: Record<string, number> = { '2026-09': 8000, '2026-10': 5000, '2026-11': 5000 };
    const fee = (m: string) => now[m] ?? 0;
    const billed: Record<string, e.Billed> = { '2026-09': { fee: 10_000, on: '', settled: {} } };
    expect(e.corrections(billed, '2026-10', fee)).toEqual([{ month: '2026-09', cents: -2000 }]);
    billed['2026-10'] = { fee: 5000, on: '', settled: { '2026-09': -2000 } };
    expect(e.corrections(billed, '2026-11', fee)).toEqual([]);
    now['2026-09'] = 7500;
    expect(e.corrections(billed, '2026-11', fee)).toEqual([{ month: '2026-09', cents: -500 }]);
  });
});

test('a payout that doesn’t add up is never called rounding', async () => {
  const b = await client(
    {
      'p.txt': payout([sale(1000, '2026-10-10')], {
        stated: 1500,
        from: '2026-10-01',
        to: '2026-10-15',
      }),
    },
    free,
  );
  const w = e.whereIsIt(b.ledger, b.results('2026-10'), '2026-10', 'USD', { stock: 0, bills: 0 });
  expect(w.steps.find((s) => s.id === 'mismatch')?.cents).toBe(-50_000);
  expect(Math.abs(w.steps.find((s) => s.id === 'rounding')?.cents ?? 0)).toBeLessThanOrEqual(5);
});
test('yen have no cents in the books', async () => {
  const b = await client({
    'p.txt': payout([sale(50, '2026-10-10')], { currency: 'JPY' }).replaceAll('50.00', '5000'),
  });
  const p = b.ledger.payouts[0]!;
  expect(e.quickBooksFile(e.entriesFor(b.ledger, p))).toMatch(/,5000,/);
});
test('the order of the files and products moves nothing, the ranges included', async () => {
  const lines = [...'ABC'].flatMap((s) =>
    Array.from({ length: 9 }, (_, i) => sale(20 + i, `2026-09-1${i}`, s, `${s}${i}`)),
  );
  const fee: L = [
    'other-transaction',
    'other-transaction',
    'Subscription Fee',
    -39.99,
    '2026-09-20',
  ];
  const [a, z] = [payout([...lines, fee]), payout([fee, ...lines.toReversed()])];
  const see = async (t: string) =>
    (await client({ 'p.txt': t }, costs({ A: 5, B: 6, C: 7 })))
      .results('2026-09')
      .map((r) => [r.sku, r.left]);
  expect(await see(a)).toEqual(await see(z));
});
test('a name that begins like a formula stays a name', () => {
  expect([e.csvCell('=1+1'), e.csvCell('-5.20'), e.csvCell('@x'), e.csvCell('a,b')]).toEqual([
    "'=1+1",
    '-5.20',
    "'@x",
    '"a,b"',
  ]);
});
