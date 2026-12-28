import * as e from '@pennytold/engine';
import * as w from '@pennytold/worlds';

/**
 * Reads an invented business the way a seller would hand it over: payout files, a cost sheet with
 * every delivery, the advertising report and the bills. None of the true causes get in here.
 */
export function shopOf(
  h: w.History,
  asOfDay: number,
  o: {
    adsReport?: boolean;
    /** A month that isn't over, whose bills are known already. */ running?: string;
  } = {},
): { shop: e.Shop; ledger: e.Ledger } {
  const b = h.business;
  const ledger = new e.Ledger();
  const today = w.dayAfter(b.start, asOfDay);
  let paidUntil = '';
  for (const p of w.payouts(h, asOfDay)) {
    // A payout file exists once its two weeks are over. Sales that are held back are in none.
    if (p.end > w.dayAfter(b.start, asOfDay + 1)) continue;
    paidUntil = p.end;
    const r = new e.SettlementReader(ledger, `${p.id}.txt`);
    r.push(w.settlementText(p));
    r.end();
  }
  const months = e.byMonth(ledger, 'USD');
  const products = new Map<string, e.ProductFacts>();
  for (const p of b.products) {
    const s = p.good.sides;
    products.set(p.sku, {
      sku: p.sku,
      name: p.name,
      cubicFeet: (s[0] * s[1] * s[2]) / 1728,
      onShelf: new Map([...h.stock].map(([m, row]) => [m, row.get(p.sku) ?? 0])),
    });
  }
  const batches: e.Batch[] = b.products.flatMap((p) =>
    p.batches.map((x) => ({
      sku: p.sku,
      day: w.dayAfter(b.start, Math.max(-60, x.day)),
      units: x.units,
      goods: x.goods * 10_000,
      duty: x.duty * 10_000,
      freight: 0,
      prep: 0,
    })),
  );
  const bills: e.Bill[] = [];
  for (const month of months.cells.keys()) {
    const end = w.daysBetween(b.start, `${e.monthAfter(month)}-01`);
    if (end > asOfDay + 1 && month !== o.running) continue;
    // An advert report of a running month ends on the day it was made.
    const first = w.daysBetween(b.start, `${month}-01`);
    const gone = Math.min(1, (asOfDay + 1 - first) / (end - first));
    const named = new Map(
      [...(h.ads.get(month) ?? [])].map(([sku, c]) => [sku, Math.round(c * gone)] as const),
    );
    const sum = [...named.values()].reduce((a, x) => a + x, 0);
    if (o.adsReport !== false && sum > 0)
      bills.push({
        id: 'adverts',
        name: 'Adverts by product',
        month,
        cents: sum,
        keys: ['sales'],
        exact: named,
        stays: false,
        loose: 0,
      });
    // The invented truth has no monthly plan, so the engine is told it was nobody's.
    bills.push({
      id: 'plan',
      name: 'Plan',
      month,
      cents: 0,
      keys: ['equal'],
      exact: new Map(),
      stays: true,
      loose: 0,
    });
    const freight =
      month === o.running
        ? w.freightOf(h, month)
        : b.products.reduce(
            (a, p) =>
              a +
              ((p.good.sides[0] * p.good.sides[1] * p.good.sides[2]) / 1728) *
                b.freightPerFoot *
                (months.cells.get(month)?.get(p.sku)?.units ?? 0),
            0,
          );
    bills.push({
      id: 'freight',
      name: 'Freight',
      month,
      cents: Math.round(freight),
      keys: ['bulk', 'units'],
      stays: false,
      loose: 0.1,
    });
    for (const x of b.bills) {
      const keys: readonly e.Key[] =
        x.cause === 'brand'
          ? ['sales', 'units']
          : x.cause === 'space'
            ? ['space', 'bulk', 'equal']
            : ['units', 'sales'];
      bills.push({
        id: x.name,
        name: x.name,
        month,
        cents: x.cents,
        keys,
        stays: x.stays,
        loose: x.cause === 'brand' ? 0.9 : 0.12,
      });
    }
  }
  return { ledger, shop: { months, products, batches, bills, today, paidUntil } };
}
