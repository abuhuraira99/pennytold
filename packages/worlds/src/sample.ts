import type { CatalogueLine } from './catalogue.ts';
import { feePreviewFile } from './catalogue.ts';
import { dayAfter, type History } from './business.ts';
import { payouts, settlementText } from './settlement.ts';

/** Everything an owner would hand over by a certain day, as files in the usual layouts. */
export interface SampleFile {
  readonly name: string;
  readonly text: string;
}
const money = (cents: number) => (cents / 100).toFixed(2);

export function sampleFiles(h: History, asOfDay: number): SampleFile[] {
  const b = h.business;
  const today = dayAfter(b.start, asOfDay);
  const out: SampleFile[] = [];
  for (const p of payouts(h, asOfDay)) {
    if (p.end > dayAfter(b.start, asOfDay + 1)) continue;
    out.push({ name: `settlement-${p.start}.txt`, text: settlementText(p) });
  }
  const lines: CatalogueLine[] = b.products.map((p, i) => ({
    sku: p.sku,
    asin: `B0SAMPLE${String(i).padStart(2, '0')}`,
    name: p.name,
    thing: p.good.thing,
    category: p.good.category,
    group: p.good.group,
    price: p.price,
    sides: p.good.sides,
    ounces: p.good.ounces,
    cost: null,
    unitsPerMonth: Math.round(p.perDay * 30),
    ages: [0, 0, 0, 0, 0, 0, 0],
  }));
  out.push({ name: 'fee-preview.txt', text: feePreviewFile(lines, today) });
  const batches = b.products.flatMap((p) =>
    p.batches
      .filter((x) => x.day <= asOfDay)
      .map((x) =>
        [
          p.sku,
          dayAfter(b.start, x.day),
          x.units,
          money(x.goods),
          '',
          money(x.duty),
          '',
          'USD',
          '',
        ].join(','),
      ),
  );
  out.push({
    name: 'deliveries.csv',
    text: `sku,day,units,goods,freight,duty,prep,currency,rate\n${batches.join('\n')}\n`,
  });
  const ads = [...h.ads]
    .filter(([m]) => m < today.slice(0, 7))
    .flatMap(([m, row]) => [...row].map(([sku, c]) => `${m},${sku},${money(c)}`));
  out.push({ name: 'ads-by-product.csv', text: `month,sku,spend\n${ads.join('\n')}\n` });
  const back = h.events.flatMap((e) =>
    e.kind === 'refund' && e.day <= asOfDay
      ? [
          [
            `${dayAfter(b.start, e.day)}T08:00:00+00:00`,
            e.order,
            e.sku,
            '',
            '',
            '',
            1,
            'ABE2',
            e.resold ? 'SELLABLE' : 'CUSTOMER_DAMAGED',
            'UNWANTED_ITEM',
            '',
            '',
            '',
          ].join(','),
        ]
      : [],
  );
  out.push({
    name: 'customer-returns.csv',
    text: `return-date,order-id,sku,asin,fnsku,product-name,quantity,fulfillment-center-id,detailed-disposition,reason,status,license-plate-number,customer-comments\n${back.join('\n')}\n`,
  });
  return out;
}
/** Freight of one month, as the invoice would say it. */
export function freightOf(h: History, month: string): number {
  return Math.round([...(h.truth.get(month)?.values() ?? [])].reduce((a, t) => a + t.freight, 0));
}
