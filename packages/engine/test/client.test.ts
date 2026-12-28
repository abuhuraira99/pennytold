import { usFees } from '@pennytold/fees';
import { SHOPS, daysBetween, freightOf, live, sampleFiles, trulyLeft } from '@pennytold/worlds';
import { beforeAll, describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';

const b = SHOPS[0]!.business;
const h = live(b);
const asOf = daysBetween(b.start, '2026-11-12');
const settings: e.Settings = {
  ...e.NO_SETTINGS,
  bills: [
    {
      id: 'brand',
      name: 'Brand adverts by hand',
      cents: 1,
      from: '2020-01',
      to: '2020-01',
      keys: ['sales'],
      stays: false,
      trust: 'unsure',
    },
    ...b.bills
      .filter((x) => x.cause !== 'brand')
      .map((x): e.OwnBill => ({
        id: x.name,
        name: x.name,
        cents: x.cents,
        from: '2026-07',
        to: null,
        keys: x.cause === 'space' ? ['space', 'bulk'] : ['units'],
        stays: x.stays,
        trust: 'known',
      })),
    ...['2026-07', '2026-08', '2026-09', '2026-10'].map((m): e.OwnBill => ({
      id: 'freight',
      name: 'Freight',
      cents: freightOf(h, m),
      from: m,
      to: m,
      keys: ['bulk'],
      stays: false,
      trust: 'known',
    })),
  ],
};
const c = new e.ClientBook(usFees, settings);
beforeAll(async () => {
  for (const f of sampleFiles(h, asOf)) await c.add(f.name, new TextEncoder().encode(f.text));
});

describe('a client from its files', () => {
  test('every file is recognised and nothing is wrong with it', () => {
    const kinds = c.reports.map((r) => r.kind);
    expect(new Set(kinds)).toEqual(
      new Set(['settlement', 'feePreview', 'batches', 'ads', 'returns']),
    );
    expect(c.reports.flatMap((r) => [...r.troubles, ...r.refused])).toEqual([]);
    expect(c.gaps()).toEqual([]);
    expect(e.unaccounted(c.ledger, c.shop().shop.months)).toBe(0);
  });
  test('the results hold the truth', () => {
    const list = c.results('2026-09');
    expect(list.map((r) => r.sku).sort()).toEqual(['LUNCHBOX', 'MUG', 'TEAPOT']);
    for (const r of list) {
      const truth = trulyLeft(h.truth.get('2026-09')!.get(r.sku)!) * 10_000;
      expect([r.sku, truth >= r.left!.low && truth <= r.left!.high]).toEqual([r.sku, true]);
    }
  });
  test('adverts beyond the report become a shared bill of their own', () => {
    const bills = c
      .shop()
      .shop.bills.filter((x) => x.month === '2026-09')
      .map((x) => x.name);
    expect(bills).toContain('Adverts by product');
    expect(bills).toContain('Adverts for the whole shop');
  });
  test('sizes that were charged right aren’t accused', () => {
    expect(c.looks().size).toEqual([]);
  });
  test('explaining an unknown line moves it, and taking it back brings it back', async () => {
    const odd = new e.ClientBook(usFees);
    await odd.add(
      's.txt',
      new TextEncoder().encode(
        sampleFiles(h, asOf)[0]!.text.replace(/Subscription Fee/g, 'Carbon Fee'),
      ),
    );
    const u = odd.shop().shop.months.unknown;
    expect(u.map((x) => [x.line, x.cents])).toEqual([['Carbon Fee', -3999]]);
    odd.settings = { ...e.NO_SETTINGS, understood: { [e.lineName(u[0]!)]: 'plan' } };
    expect(odd.shop().shop.months.unknown).toEqual([]);
    odd.settings = { ...e.NO_SETTINGS, understood: { [e.lineName(u[0]!)]: '' } };
    expect(odd.shop().shop.months.unknown).toHaveLength(1);
  });
});
