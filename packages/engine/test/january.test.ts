import { CENT, DOLLAR, micros, usFees } from '@pennytold/fees';
import { catalogue, costFile, feePreviewFile, inventoryFile } from '@pennytold/worlds';
import { beforeAll, describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';

const today = '2026-12-28';
const moments = e.MOMENTS_2027(today);
const bytes = (s: string) => new TextEncoder().encode(s);
const lines = catalogue('test', 900);
let items: e.CheckItem[] = [];
let checked: e.Checked[] = [];

beforeAll(async () => {
  const files = await Promise.all([
    e.readSellerFile('fees.txt', bytes(feePreviewFile(lines))),
    e.readSellerFile('stock.csv', bytes(inventoryFile(lines))),
    e.readSellerFile('costs.csv', bytes(costFile(lines))),
  ]);
  items = e.gather(usFees, files, today).items;
  checked = items.map((i) => e.check(usFees, i, moments));
});

describe('a whole catalogue', () => {
  test('every product comes back once, and the types match Amazon’s own fees', () => {
    expect(items.map((i) => i.id).sort()).toEqual(lines.map((l) => l.sku).sort());
    expect(checked.every((c) => c.amazon === 'agrees')).toBe(true);
  });
  test('a missing cost is never a zero', () => {
    const blank = lines.filter((l) => l.cost === null).map((l) => l.sku);
    expect(blank.length).toBeGreaterThan(20);
    for (const c of checked) {
      const missing = blank.includes(c.item.id);
      expect(c.pile === 'cantTell').toBe(missing);
      if (missing) {
        expect(c.after?.left).toBeNull();
        expect(c.restore).toBeNull();
        expect(c.mostForAds).toBeNull();
        // The change in fees is known all the same.
        expect(c.change).not.toBeNull();
      }
    }
  });
  test('the parts of a sale are exactly the price', () => {
    for (const c of checked)
      for (const s of [c.before, c.today, c.after])
        if (s && s.maker !== null && s.left !== null)
          expect(
            s.maker + s.commission + s.delivery.total + s.shelf + s.adverts + s.returns + s.left,
          ).toBe(s.price);
  });
  test('the price that restores the margin does, and a cent less doesn’t', () => {
    let seen = 0;
    for (const c of checked) {
      if (c.restore === null || !c.before) continue;
      seen++;
      const at = (p: number) =>
        e.sale(usFees, c.item, moments.after, { price: p })?.left ?? -Infinity;
      expect(at(c.restore)).toBeGreaterThanOrEqual(c.before.left ?? 0);
      if (c.restore - CENT >= (c.item.price ?? 0))
        expect(at(c.restore - CENT)).toBeLessThan(c.before.left ?? 0);
    }
    expect(seen).toBeGreaterThan(200);
  });
  test('every box that is offered costs exactly that much less', () => {
    let seen = 0;
    for (const c of checked)
      for (const b of c.boxes) {
        seen++;
        const now = e.sale(usFees, c.item, moments.after);
        const then = e.sale(usFees, c.item, moments.after, { parcel: b.parcel });
        expect((now?.delivery.total ?? 0) - (then?.delivery.total ?? 0)).toBe(b.saves);
        expect(b.to).toBeLessThan(b.from);
        expect(b.effort).toBeLessThanOrEqual(0.15);
        // Only the one thing it names is changed.
        const changed = [0, 1, 2].filter(
          (i) => ![...(c.item.parcel?.sides ?? [])].includes(b.parcel.sides[i] ?? 0),
        );
        expect(changed.length).toBe(b.what === 'weight' ? 0 : 1);
      }
    expect(seen).toBeGreaterThan(200);
  });
  test('a lower price is only offered when it leaves more', () => {
    for (const c of checked) {
      if (!c.below) continue;
      const now = e.sale(usFees, c.item, moments.after)?.beforeCost ?? 0;
      const then = e.sale(usFees, c.item, moments.after, { price: c.below.price })?.beforeCost ?? 0;
      expect(then - now).toBe(c.below.more);
      expect(c.below.more).toBeGreaterThanOrEqual(CENT);
    }
  });
});

describe('one product by hand', () => {
  const one = (o: Partial<e.CheckItem>): e.CheckItem => ({
    id: 'one',
    name: 'One',
    price: micros('24.99'),
    parcel: { sides: [10, 8, 0.76], ounces: 10 },
    category: 'Home and Kitchen',
    type: 'nonApparel',
    cost: micros('6.00'),
    ads: null,
    returnRate: null,
    unitsPerMonth: null,
    stock: null,
    ...o,
  });
  test('0.76 inches thick: the small size starts at 0.75', () => {
    const c = e.check(usFees, one({}), moments);
    const thin = c.boxes.find((b) => b.what === 'shortest');
    // 10 oz on the scale: $4.26 as a large item, $4.06 as a small one, plus 3.5% on each.
    expect(thin?.to).toBe(0.75);
    expect(thin?.tier).toBe('Small standard');
    expect(thin?.saves).toBe(micros('4.41') - micros('4.20'));
  });
  test('just over $50 a lower price can leave more', () => {
    const c = e.check(usFees, one({ price: micros('50.49') }), moments);
    expect(c.below?.price).toBe(50 * DOLLAR);
  });
  test('the holiday rate makes today look worse than January', () => {
    const c = e.check(usFees, one({ parcel: { sides: [10, 8, 3], ounces: 24 } }), moments);
    expect(c.change).toBeLessThan(0);
    expect(c.changeFromToday).toBeGreaterThan(0);
  });
  test('returns and ads count only when they are given', () => {
    const bare = e.check(usFees, one({}), moments);
    const full = e.check(usFees, one({ ads: micros('2.00'), returnRate: 0.05 }), moments);
    expect(bare.after?.returns).toBe(0);
    expect(full.after?.adverts).toBe(2 * DOLLAR);
    expect(full.after?.returns).toBeGreaterThan(0);
    // The most for ads doesn't depend on what is spent now.
    expect(e.check(usFees, one({ ads: micros('2.00') }), moments).mostForAds).toBe(bare.mostForAds);
  });
});

describe('files as people have them', () => {
  const sheet = (text: string) => e.readSellerFile('costs.csv', bytes(text));
  test('a title above the header, dollar signs, freight in its own column', async () => {
    const f = await sheet(
      'My costs 2026\n\nSeller SKU,Unit cost,Freight\nA-1,"$1,204.50",3\nA-2,,1\nA-3,abc,1\nA-1,5,0\n',
    );
    if (f.kind !== 'costs') throw new Error(f.kind);
    expect(f.costs.map((c) => c.cost)).toEqual([micros('1207.50'), null, null]);
    expect(f.notes.map((n) => [n.what, n.count])).toEqual([
      ['badNumber', 1],
      ['twice', 1],
    ]);
  });
  test('a cost of zero is kept and pointed out', async () => {
    const f = await sheet('sku,cost\nA,0\n');
    if (f.kind !== 'costs') throw new Error(f.kind);
    expect(f.costs[0]?.cost).toBe(0);
    expect(f.notes[0]?.what).toBe('costOfZero');
  });
  test('Excel’s Windows alphabet, semicolons and decimal commas', async () => {
    const f = await e.readSellerFile(
      'c.csv',
      Uint8Array.from('sku;cost\nCAF\u00c9;4,50\n', (c) => c.charCodeAt(0)),
    );
    if (f.kind !== 'costs') throw new Error(f.kind);
    expect(f.costs[0]).toMatchObject({ sku: 'CAFÉ', cost: micros('4.50') });
  });
  test('another country’s store is left out and said so', async () => {
    const t = feePreviewFile(catalogue('uk', 3)).replace(/\tUS\t/, '\tGB\t');
    const f = await e.readSellerFile('f.txt', bytes(t));
    if (f.kind !== 'feePreview') throw new Error(f.kind);
    expect(f.fees.length).toBe(2);
    expect(f.notes[0]).toMatchObject({ what: 'otherStore', count: 1 });
  });
  test('a file it doesn’t know is named with its columns', async () => {
    const f = await sheet('date,visits\n2026-01-01,4\n');
    expect(f).toMatchObject({ kind: 'unknown', headers: ['date', 'visits'] });
  });
  test('centimetres and grams', async () => {
    const t = feePreviewFile(catalogue('cm', 1));
    const [head = '', row = ''] = t.split('\r\n');
    const cells = row.split('\t');
    const h = head.split('\t');
    cells[h.indexOf('longest-side')] = '25.4';
    cells[h.indexOf('unit-of-dimension')] = 'centimeters';
    cells[h.indexOf('item-package-weight')] = '453.592';
    cells[h.indexOf('unit-of-weight')] = 'grams';
    const f = await e.readSellerFile('f.txt', bytes(`${head}\r\n${cells.join('\t')}`));
    if (f.kind !== 'feePreview') throw new Error(f.kind);
    expect(f.fees[0]?.parcel?.sides[0]).toBeCloseTo(10, 6);
    expect(f.fees[0]?.parcel?.ounces).toBeCloseTo(16, 3);
  });
});
