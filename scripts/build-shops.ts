/**
 * Works out the six shops of the showpiece and writes them down, so that the first page doesn't
 * have to simulate half a year before it can show anything. A test checks that the file is current.
 *
 *   node scripts/build-shops.ts
 */
import { writeFileSync } from 'node:fs';
import { SHOPS, inHand, live, trulyLeft, usualWay, type Shop } from '@pennytold/worlds';
import { showTogether } from '@pennytold/engine';

export type Kind = 'measured' | 'shared' | 'assumed';
export interface Told {
  readonly id: string;
  readonly owner: string;
  readonly shop: string;
  readonly trap: string;
  readonly products: readonly {
    readonly sku: string;
    readonly thing: string;
    readonly name: string;
    readonly price: number;
    readonly sold: number;
    readonly back: number;
    /** Returns that had arrived when the month ended. That is all a dashboard can know then. */
    readonly early: number;
    /** What an ordinary dashboard says about September, in cents. */
    readonly dashboard: number;
    /** One September sale, taken apart. The parts and what is left are exactly the price. */
    readonly parts: readonly { readonly id: string; readonly cents: number; readonly kind: Kind }[];
    readonly left: number;
    /** The owner's till after one, two and three months without this product, in cents. */
    readonly without: readonly [number, number, number];
  }[];
  /** The one that really has to go, and the one the dashboard would send away. */
  readonly go: string;
  readonly looksWorst: string;
}
export function tell(s: Shop): Told {
  const b = s.business;
  const h = live(b);
  const usual = usualWay(h, 62, 92);
  const products = b.products.map((p) => {
    const t = h.truth.get('2026-09')?.get(p.sku);
    const u = usual.find((x) => x.sku === p.sku);
    if (!t || !u) throw new Error(`${p.sku} sold nothing in September`);
    const n = t.units;
    const raw: [string, Kind, number][] = [
      ['maker', 'measured', t.goods + t.duty],
      ['ship', 'shared', t.freight],
      ['commission', 'measured', t.commission],
      ['delivery', 'measured', t.delivery],
      ['shelf', 'shared', t.shelf],
      ['advert', 'measured', t.ads],
      ['brand', 'shared', t.shared['Brand adverts'] ?? 0],
      ['rent', 'shared', t.shared['Workshop rent'] ?? 0],
      ['help', 'shared', t.shared['Packing help'] ?? 0],
      ['back', 'assumed', t.refunds + t.processing],
    ];
    const micros = raw.map(([, , c]) => Math.round((c / n) * 10_000));
    const shown = showTogether([...micros, Math.round((trulyLeft(t) / n) * 10_000)]);
    const parts = raw.map(([id, kind], i) => ({ id, cents: shown.parts[i] ?? 0, kind }));
    const without = live(b, { drop: [{ sku: p.sku, day: s.tonight }] });
    const till = [31, 61, 92].map((d) =>
      Math.round(inHand(b, h, without, s.tonight, s.tonight + d)),
    ) as [number, number, number];
    const spent = parts.reduce((a, x) => a + x.cents, 0);
    return {
      sku: p.sku,
      thing: p.good.thing,
      name: p.name,
      price: p.price,
      sold: n,
      back: t.returned,
      early: h.events.filter(
        (e) => e.kind === 'refund' && e.sku === p.sku && e.day < 92 && e.sold >= 62,
      ).length,
      dashboard: Math.round(u.profit),
      parts,
      left: p.price - spent,
      without: till,
    };
  });
  const go = [...products].sort((x, y) => y.without[2] - x.without[2])[0];
  const worst = [...products].sort((x, y) => x.dashboard - y.dashboard)[0];
  return {
    id: b.id,
    owner: b.owner,
    shop: b.shop,
    trap: s.trap,
    products,
    go: go?.sku ?? '',
    looksWorst: worst?.sku ?? '',
  };
}
export const all = (): Told[] => SHOPS.map(tell);
if (process.argv[1]?.endsWith('build-shops.ts')) {
  const list = all();
  writeFileSync('apps/web/src/show/shops.json', `${JSON.stringify(list, null, 1)}\n`);
  for (const t of list)
    console.log(
      t.owner,
      '| must go',
      t.go,
      '| looks worst',
      t.looksWorst,
      '|',
      t.products
        .map(
          (p) =>
            `${p.name} ${p.dashboard / 100} left ${p.left / 100} without ${p.without.map((x) => Math.round(x / 100)).join('/')}`,
        )
        .join('; '),
    );
}
