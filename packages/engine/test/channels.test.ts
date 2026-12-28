import { usFees } from '@pennytold/fees';
import { SHOPS, live, payouts, settlementText } from '@pennytold/worlds';
import { describe, expect, test } from 'vitest';
import * as e from '../src/index.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const sums = (l: e.Ledger) => {
  const by: Record<string, number> = {};
  l.each((_, c, place) => (by[place ?? '?'] = (by[place ?? '?'] ?? 0) + c));
  return by;
};

describe('other channels', () => {
  test('Shopify: fees are taken off, and an adjustment stays unexplained', () => {
    const csv = `Transaction Date,Type,Order,Card Brand,Card Source,Payout Status,Payout Date,Payout ID,Available On,Amount,Fee,Net,Checkout,Payment Method Name,Presentment Amount,Presentment Currency,Currency
2026-09-02 11:26:40 -0400,charge,#1001,visa,online,paid,2026-09-05,900,2026-09-05,40.00,1.46,38.54,c1,card,40.00,USD,USD
2026-09-03 09:00:00 -0400,refund,#1001,visa,online,paid,2026-09-05,900,2026-09-05,-40.00,0.00,-40.00,c1,card,-40.00,USD,USD
2026-09-03 10:00:00 -0400,adjustment,,,,paid,2026-09-05,900,2026-09-05,-15.00,0.00,-15.00,,,,,USD
`;
    const l = new e.Ledger();
    expect(e.readChannel(l, 'payments.csv', csv)).toEqual([]);
    expect(l.payouts[0]).toMatchObject({
      id: '900',
      channel: 'shopify',
      deposit: '2026-09-05',
      sum: -1646,
    });
    expect(sums(l)).toEqual({ price: 4000, commission: -146, refund: -4000, '?': -1500 });
    expect(e.unaccounted(l, e.byMonth(l, 'USD'))).toBe(0);
  });
  test('eBay: notes above the table, -- for nothing, and a net that is checked', () => {
    const csv = `"Transaction report"\n"All amounts are in USD"\n\nTransaction creation date,Type,Order number,Net amount,Payout currency,Payout date,Payout ID,Item ID,Custom label,Quantity,Item subtotal,Shipping and handling,Final Value Fee - fixed,Final Value Fee - variable,Description
"Sep 3, 2026",Order,11-1,30.05,USD,"Sep 6, 2026",77,555,MUG,1,29.99,5.00,-0.40,-4.54,--
"Sep 4, 2026",Order,11-2,99.00,USD,"Sep 6, 2026",77,555,MUG,1,29.99,5.00,-0.40,-4.54,--
"Sep 4, 2026",Other fee,--,-3.00,USD,"Sep 6, 2026",77,--,--,--,--,--,--,--,Promoted Listings Ad Fee
`;
    const l = new e.Ledger();
    const t = e.readChannel(l, 'ebay.csv', csv);
    expect(t).toEqual([{ what: 'doesNotMatch', payout: '77, row 6', by: -6895, currency: 'USD' }]);
    expect(sums(l)).toEqual({ price: 5998, extras: 1000, commission: -988, adverts: -300 });
  });
  test('reading an export twice changes nothing', () => {
    const csv =
      'Transaction Date,Type,Order,Payout Status,Payout Date,Payout ID,Amount,Fee,Net,Currency\n2026-09-02,charge,#1,paid,2026-09-05,1,10.00,0.59,9.41,USD\n';
    const l = new e.Ledger();
    e.readChannel(l, 'a', csv);
    expect(e.readChannel(l, 'a', csv)).toEqual([{ what: 'alreadyRead', payout: '1' }]);
    expect(l.size).toBe(2);
  });
});

describe('charges worth a second look', () => {
  const b = SHOPS[0]!.business;
  // Amazon measured the mug 3 inches longer than it is.
  const wrong = {
    ...b,
    products: b.products.map((p) =>
      p.sku === 'MUG' ? { ...p, mismeasured: [8.2, 6.4, 6.1] as const } : p,
    ),
  };
  const h = live(wrong);
  const ledger = new e.Ledger();
  for (const p of payouts(h)) {
    const r = new e.SettlementReader(ledger, 'f');
    r.push(settlementText(p));
    r.end();
  }
  const items = new Map(
    b.products.map((p) => [
      p.sku,
      {
        parcel: { sides: p.good.sides, ounces: p.good.ounces },
        category: p.good.category,
        type: 'nonApparel' as const,
        price: p.price * 10_000,
      },
    ]),
  );
  test('a wrong size is found with its lines, and right sizes aren’t accused', () => {
    const looks = e.sizeLooks(ledger, usFees, items);
    expect(looks.map((l) => l.sku)).toEqual(['MUG']);
    expect(looks[0]!.units).toBe(
      h.events.filter((x) => x.kind === 'sale' && x.sku === 'MUG').length,
    );
    expect(ledger.at(looks[0]!.lines[0]!).kind.line).toBe('FBAPerUnitFulfillmentFee');
  });
  test('refunds with nothing returned', () => {
    const refunds = h.events.filter((x) => x.kind === 'refund');
    const came = refunds.slice(3);
    const report = `return-date,order-id,sku,asin,fnsku,product-name,quantity,fulfillment-center-id,detailed-disposition,reason,status,license-plate-number,customer-comments\n2026-06-30T00:00:00+00:00,x,OLD,,,,1,,SELLABLE,,,,\n${came.map((r) => `2026-09-01T00:00:00+00:00,${r.order},${r.sku},,,,1,ABC1,${r.resold ? 'SELLABLE' : 'CUSTOMER_DAMAGED'},UNWANTED_ITEM,,,`).join('\n')}`;
    const rows = e.readReturns(bytes(report))!;
    const looks = e.returnLooks(ledger, rows, e.dayNumber('2027-06-01'));
    expect(looks.map((l) => l.order).sort()).toEqual(
      refunds
        .slice(0, 3)
        .map((r) => r.order)
        .sort(),
    );
    const share = e.resoldShares(rows).get('LUNCHBOX')!;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.35);
  });
  test('units lost and never paid for', () => {
    const t =
      'Date\tFNSKU\tASIN\tMSKU\tTitle\tEvent Type\tReference ID\tQuantity\tFulfillment Center\tDisposition\tReason\tCountry\n09/02/2026\tX\tB\tMUG\tMug\tAdjustments\t1\t-4\tABC1\tSELLABLE\tM\tUS\n09/20/2026\tX\tB\tMUG\tMug\tAdjustments\t2\t1\tABC1\tSELLABLE\tF\tUS\n09/20/2026\tX\tB\tMUG\tMug\tShipments\t2\t-9\tABC1\tSELLABLE\t\tUS\n';
    expect(e.lostLooks(ledger, bytes(t))).toEqual([
      { what: 'lost', sku: 'MUG', units: 3, paidFor: 0, since: '2026-09-02' },
    ]);
  });
});
