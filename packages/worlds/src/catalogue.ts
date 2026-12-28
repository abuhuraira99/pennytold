import { CENT, closing, fulfilment, referral, usFees } from '@pennytold/fees';
import { COLOURS, GOODS } from './goods.ts';
import { typeOf } from './business.ts';
import { dice } from './random.ts';

/** A catalogue in the layout of Amazon's own files, with as many products as wanted. */
export interface CatalogueLine {
  readonly sku: string;
  readonly asin: string;
  readonly name: string;
  readonly thing: string;
  readonly category: string;
  readonly group: string;
  readonly price: number;
  readonly sides: readonly [number, number, number];
  readonly ounces: number;
  /** Everything it costs to get one onto the shelf, cents. Null where the owner never wrote it down. */
  readonly cost: number | null;
  readonly unitsPerMonth: number;
  readonly ages: readonly [number, number, number, number, number, number, number];
}
export function catalogue(seed: string, count: number, missingCosts = 0.06): CatalogueLine[] {
  const d = dice(seed);
  const out: CatalogueLine[] = [];
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  for (let i = 0; i < count; i++) {
    const g = GOODS[i % GOODS.length] ?? GOODS[0]!;
    const colour = COLOURS[Math.floor(i / GOODS.length) % COLOURS.length] ?? 'red';
    const pack = Math.floor(i / (GOODS.length * COLOURS.length)) + 1;
    const wobble = () => d.between(0.93, 1.07);
    const sides = g.sides.map((s) => Math.round(s * wobble() * 100) / 100) as [
      number,
      number,
      number,
    ];
    const price = Math.max(499, Math.round((g.price * d.between(0.82, 1.12)) / 100) * 100 - 1);
    // Some makers are dearer than others, which is why some products are thin.
    const cost = Math.round(
      g.cost * d.between(0.95, 1.9) + 60 + (sides[0] * sides[1] * sides[2]) / 9,
    );
    const speed = Math.round(Math.exp(d.between(1.6, 6)));
    const months = Math.exp(d.between(-0.6, 1.9));
    const held = Math.round(speed * months);
    const young = Math.min(held, Math.round(speed * 3));
    const rest = held - young;
    out.push({
      sku: `${g.thing.slice(0, 3).toUpperCase()}-${colour.slice(0, 3).toUpperCase()}-${String(1000 + i)}`,
      asin: `B0${Array.from({ length: 8 }, () => letters[d.whole(0, letters.length - 1)]).join('')}`,
      name: `${g.name}, ${colour}${pack > 1 ? `, set of ${pack}` : ''}`,
      thing: g.thing,
      category: g.category,
      group: g.group,
      price,
      sides,
      ounces: Math.round(g.ounces * wobble() * 10) / 10,
      cost: d.chance(missingCosts) ? null : cost,
      unitsPerMonth: speed,
      ages: [
        Math.round(young / 3),
        Math.round(young / 3),
        young - 2 * Math.round(young / 3),
        Math.round(rest * 0.6),
        Math.round(rest * 0.28),
        Math.round(rest * 0.08),
        rest - Math.round(rest * 0.6) - Math.round(rest * 0.28) - Math.round(rest * 0.08),
      ],
    });
  }
  return out;
}

const tsv = (rows: readonly (readonly (string | number)[])[], d = '\t') =>
  rows
    .map((r) =>
      r
        .map((c) =>
          d === ',' && /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c),
        )
        .join(d),
    )
    .join('\r\n') + '\r\n';
const cents = (c: number) => (c / 100).toFixed(2);

/** Amazon's Fee Preview report. Column names from Amazon's developer documentation. */
export function feePreviewFile(lines: readonly CatalogueLine[], today = '2026-12-28'): string {
  const head = [
    'sku',
    'fnsku',
    'asin',
    'amazon-store',
    'product-name',
    'product-group',
    'brand',
    'fulfilled-by',
    'your-price',
    'sales-price',
    'longest-side',
    'median-side',
    'shortest-side',
    'length-and-girth',
    'unit-of-dimension',
    'item-package-weight',
    'unit-of-weight',
    'product-size-tier',
    'currency',
    'estimated-fee-total',
    'estimated-referral-fee-per-unit',
    'estimated-variable-closing-fee',
    'estimated-order-handling-fee-per-order',
    'expected-fulfillment-fee-per-unit',
    'estimated-future-fee (Current Selling on Amazon + Future Fulfillment fees)',
    'expected-future-fulfillment-fee-per-unit',
  ];
  return tsv([
    head,
    ...lines.map((l) => {
      const s = [...l.sides].sort((a, b) => b - a) as [number, number, number];
      const item = {
        parcel: { sides: s, ounces: l.ounces },
        category: l.category,
        type: typeOf(l as never),
      };
      const now = fulfilment(usFees, item, l.price * CENT, today);
      const next = fulfilment(usFees, item, l.price * CENT, '2027-01-20');
      const ref = referral(usFees, l.category, l.price * CENT, today).fee / CENT;
      const close = closing(usFees, l.category, today) / CENT;
      return [
        l.sku,
        `X00${l.asin.slice(2, 9)}`,
        l.asin,
        'US',
        l.name,
        l.group,
        'Hollow Pine',
        'Amazon',
        cents(l.price),
        cents(l.price),
        s[0].toFixed(2),
        s[1].toFixed(2),
        s[2].toFixed(2),
        (s[0] + 2 * (s[1] + s[2])).toFixed(2),
        'inches',
        (l.ounces / 16).toFixed(4),
        'pounds',
        now.size.tier.replace(' ', '-') + (now.size.group === 'standard' ? '-size' : ''),
        'USD',
        cents(now.total / CENT + ref + close),
        cents(ref),
        cents(close),
        '--',
        cents(now.total / CENT),
        cents(next.total / CENT + ref + close),
        cents(next.total / CENT),
      ];
    }),
  ]);
}

/** Amazon's Manage Inventory Health report, the columns the check uses and their neighbours. */
export function inventoryFile(lines: readonly CatalogueLine[], today = '2026-12-28'): string {
  const head = [
    'snapshot-date',
    'sku',
    'fnsku',
    'asin',
    'product-name',
    'condition',
    'available',
    'pending-removal-quantity',
    'inv-age-0-to-90-days',
    'inv-age-91-to-180-days',
    'inv-age-181-to-270-days',
    'inv-age-271-to-365-days',
    'inv-age-365-plus-days',
    'currency',
    'units-shipped-t7',
    'units-shipped-t30',
    'units-shipped-t60',
    'units-shipped-t90',
    'your-price',
    'sales-price',
    'item-volume',
    'volume-unit-measurement',
    'marketplace',
    'product-group',
    'days-of-supply',
    'inv-age-0-to-30-days',
    'inv-age-31-to-60-days',
    'inv-age-61-to-90-days',
  ];
  return tsv(
    [
      head,
      ...lines.map((l) => {
        const [a, b, c, d, e, f, g] = l.ages;
        const all = l.ages.reduce((x, y) => x + y, 0);
        return [
          today,
          l.sku,
          `X00${l.asin.slice(2, 9)}`,
          l.asin,
          l.name,
          'New',
          all,
          0,
          a + b + c,
          d,
          e,
          f,
          g,
          'USD',
          Math.round(l.unitsPerMonth / 4),
          l.unitsPerMonth,
          l.unitsPerMonth * 2,
          l.unitsPerMonth * 3,
          cents(l.price),
          cents(l.price),
          ((l.sides[0] * l.sides[1] * l.sides[2]) / 1728).toFixed(4),
          'cubic feet',
          'US',
          l.group,
          Math.round((all / Math.max(1, l.unitsPerMonth)) * 30),
          a,
          b,
          c,
        ];
      }),
    ],
    ',',
  );
}

/** A cost sheet as an owner keeps it. */
export const costFile = (lines: readonly CatalogueLine[]): string =>
  tsv(
    [
      ['SKU', 'Product', 'Landed cost'],
      ...lines.map((l) => [l.sku, l.name, l.cost === null ? '' : cents(l.cost)]),
    ],
    ',',
  );
