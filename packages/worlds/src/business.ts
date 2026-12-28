import {
  CENT,
  closing,
  cubicFeet,
  fulfilment,
  referral,
  refundAdministration,
  returnsProcessing,
  sizeOf,
  storageBill,
  storageRate,
  usFees,
  type Parcel,
  type ProductType,
} from '@pennytold/fees';
import type { Good } from './goods.ts';
import { dice, type Dice } from './random.ts';

/**
 * An invented business in which every cost has a known cause. The files a seller would download
 * and the true answer both come from the same list of events, so the answer can't be wrong.
 */

export interface Batch {
  /** Day of the business on which it can be sold. */
  readonly day: number;
  readonly units: number;
  /** Cents per unit: what the maker was paid, and duty. */
  readonly goods: number;
  readonly duty: number;
}
export interface Product {
  readonly sku: string;
  readonly name: string;
  readonly good: Good;
  readonly price: number;
  readonly perDay: number;
  /** Twelve factors, January first. */
  readonly season?: readonly number[];
  readonly batches: readonly Batch[];
  readonly returns: number;
  /** From this day on, sales come back at another rate. */
  readonly returnsLater?: { readonly day: number; readonly rate: number };
  /** Usual days between a sale and its refund. */
  readonly returnDays: number;
  /** Share of returned units that can be sold again. */
  readonly resell: number;
  /** Advertising that names this product, cents per sale on average. */
  readonly ads: number;
  /** How much of the brand's shared advertising is really for this product. */
  readonly brandPull: number;
  /** Amazon measured it wrong and charges for these sides. */
  readonly mismeasured?: readonly [number, number, number];
}
/** A bill that arrives once a month for everything together. */
export interface Bill {
  readonly name: string;
  readonly cents: number;
  /** What really makes it grow. This is the part a seller usually doesn't know. */
  readonly cause: 'space' | 'units' | 'brand' | 'equal';
  /** True when the bill would stay the same after dropping a product. */
  readonly stays: boolean;
}
export interface Business {
  readonly id: string;
  readonly owner: string;
  readonly shop: string;
  /** First day, a first of a month. */
  readonly start: string;
  readonly days: number;
  readonly products: readonly Product[];
  readonly bills: readonly Bill[];
  /** Freight per container-like shipment, cents per cubic foot. */
  readonly freightPerFoot: number;
}

export interface Sale {
  readonly kind: 'sale';
  readonly day: number;
  readonly order: string;
  readonly sku: string;
  readonly batch: number;
  readonly price: number;
  readonly tax: number;
  readonly commission: number;
  readonly closing: number;
  readonly delivery: number;
}
export interface Refund {
  readonly kind: 'refund';
  readonly day: number;
  readonly sold: number;
  readonly order: string;
  readonly sku: string;
  readonly batch: number;
  readonly price: number;
  readonly tax: number;
  readonly commissionBack: number;
  readonly admin: number;
  readonly processing: number;
  readonly resold: boolean;
}
export type Event = Sale | Refund;

/** Everything that belongs to the sales of one product in one month, whenever it was billed. */
export interface Truth {
  units: number;
  returned: number;
  revenue: number;
  refunds: number;
  commission: number;
  delivery: number;
  goods: number;
  duty: number;
  freight: number;
  shelf: number;
  ads: number;
  processing: number;
  shared: Record<string, number>;
}
export interface History {
  readonly business: Business;
  readonly parcel: ReadonlyMap<string, Parcel>;
  readonly events: readonly Event[];
  /** Per month (2026-09), per product: Amazon's storage and the named advertising, in cents. */
  readonly shelf: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly ads: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly brandAds: ReadonlyMap<string, number>;
  /** Average units on the shelf, per month and product. */
  readonly stock: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly left: ReadonlyMap<string, { units: number; ageDays: number }[]>;
  /** The true answer, by month of sale and product, in cents (shares may have fractions). */
  readonly truth: ReadonlyMap<string, ReadonlyMap<string, Truth>>;
}

const DAY = 86_400_000;
/** Plain calendar arithmetic on days written as 2026-09-01. */
const DATES = new Map<string, string[]>();
export function dayAfter(start: string, n: number): string {
  // Simulations ask for the same few hundred days a million times.
  let known = DATES.get(start);
  if (!known) DATES.set(start, (known = []));
  if (n < 0) return dayFrom(start, n);
  return (known[n] ??= dayFrom(start, n));
}
function dayFrom(start: string, n: number): string {
  return new Date(Date.parse(`${start}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export const typeOf = (g: Good): ProductType =>
  g.category === 'Clothing and Accessories' ? 'apparel' : 'nonApparel';
const empty = (): Truth => ({
  units: 0,
  returned: 0,
  revenue: 0,
  refunds: 0,
  commission: 0,
  delivery: 0,
  goods: 0,
  duty: 0,
  freight: 0,
  shelf: 0,
  ads: 0,
  processing: 0,
  shared: {},
});

const into = <T>(map: Map<string, Map<string, T>>, a: string, b: string, make: () => T): T => {
  let inner = map.get(a);
  if (!inner) map.set(a, (inner = new Map()));
  let value = inner.get(b);
  if (value === undefined) inner.set(b, (value = make()));
  return value;
};

/** Lives through the business day by day. `drop` leaves products out from a day on. */
export function live(
  b: Business,
  options: { drop?: { sku: string; day: number }[]; tail?: number } = {},
): History {
  const root: Dice = dice(b.id);
  const events: Event[] = [];
  const shelf = new Map<string, Map<string, number>>();
  const ads = new Map<string, Map<string, number>>();
  const stock = new Map<string, Map<string, number>>();
  const truth = new Map<string, Map<string, Truth>>();
  const left = new Map<string, { units: number; ageDays: number }[]>();
  const parcel = new Map<string, Parcel>();
  const volumeDays = new Map<string, Map<string, number>>();
  // Returns and storage of the last sales arrive after the business stops selling.
  const horizon = b.days + (options.tail ?? 75);
  for (const p of b.products) {
    const roll = root.fork(p.sku);
    const real: Parcel = { sides: p.good.sides, ounces: p.good.ounces };
    parcel.set(p.sku, real);
    const billed: Parcel = p.mismeasured ? { sides: p.mismeasured, ounces: p.good.ounces } : real;
    const type = typeOf(p.good);
    const feet = cubicFeet(real);
    const piles = p.batches.map((x, i) => ({ ...x, i, have: 0 }));
    const dropDay = options.drop?.find((d) => d.sku === p.sku)?.day ?? Infinity;
    const back: { day: number; run: () => void }[] = [];
    for (let day = 0; day < horizon; day++) {
      const date = dayAfter(b.start, day);
      const month = date.slice(0, 7);
      for (const pile of piles)
        if (pile.day === day || (day === 0 && pile.day < 0)) pile.have += pile.units;
      for (const r of back) if (r.day === day) r.run();
      const selling = day < b.days && day < dropDay;
      const season = p.season?.[Number(date.slice(5, 7)) - 1] ?? 1;
      const wanted = selling ? roll.count(p.perDay * season) : 0;
      let sold = 0;
      for (let k = 0; k < wanted; k++) {
        const pile = piles.find((x) => x.have > 0);
        if (!pile) break;
        pile.have--;
        sold++;
        const price = p.price;
        const f = fulfilment(
          usFees,
          { parcel: billed, category: p.good.category, type },
          price * CENT,
          date,
        );
        const commission = referral(usFees, p.good.category, price * CENT, date).fee / CENT;
        const close = closing(usFees, p.good.category, date) / CENT;
        const order = `${100 + roll.whole(11, 99)}-${roll.whole(1000000, 9999999)}-${roll.whole(1000000, 9999999)}`;
        const sale: Sale = {
          kind: 'sale',
          day,
          order,
          sku: p.sku,
          batch: pile.i,
          price,
          tax: Math.round(price * roll.pick([0, 0.0625, 0.07, 0.0825])),
          commission,
          closing: close,
          delivery: f.total / CENT,
        };
        events.push(sale);
        const t = into(truth, month, p.sku, empty);
        t.units++;
        t.revenue += price;
        t.commission += commission + close;
        t.delivery += sale.delivery;
        t.goods += pile.goods;
        t.duty += pile.duty;
        t.freight += feet * b.freightPerFoot;
        const rate = p.returnsLater && day >= p.returnsLater.day ? p.returnsLater.rate : p.returns;
        if (roll.chance(rate)) {
          const wait = Math.max(3, Math.round(p.returnDays * Math.exp(0.45 * roll.bell())));
          const resold = roll.chance(p.resell);
          const goods = pile.goods + pile.duty + feet * b.freightPerFoot;
          back.push({
            day: day + wait,
            run: () => {
              const rf =
                refundAdministration(usFees, p.good.category, commission * CENT, date) / CENT;
              const pf = returnsProcessing(
                usFees,
                { parcel: billed, category: p.good.category, type },
                date,
              );
              const processing = pf.aboveThresholdOnly ? 0 : pf.fee / CENT;
              events.push({
                kind: 'refund',
                day: day + wait,
                sold: day,
                order,
                sku: p.sku,
                batch: pile.i,
                price,
                tax: sale.tax,
                commissionBack: commission,
                admin: rf,
                processing,
                resold,
              });
              t.returned++;
              t.refunds += price;
              t.commission += rf - commission;
              t.processing += processing;
              if (resold) {
                pile.have++;
                t.goods -= pile.goods;
                t.duty -= pile.duty;
                t.freight -= goods - pile.goods - pile.duty;
              }
            },
          });
        }
      }
      if (selling && p.ads > 0) {
        // Advertising is paid for clicks, whether or not anybody buys that day.
        const spend = Math.round(p.ads * p.perDay * season * roll.between(0.7, 1.3));
        into(ads, month, p.sku, () => 0);
        ads.get(month)?.set(p.sku, (ads.get(month)?.get(p.sku) ?? 0) + spend);
        into(truth, month, p.sku, empty).ads += spend;
      }
      void sold;
      const days = new Date(
        Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
      ).getUTCDate();
      const size = sizeOf(usFees, real, date);
      let units = 0;
      let bill = 0;
      for (const pile of piles) {
        if (pile.have === 0) continue;
        units += pile.have;
        bill +=
          storageBill(
            storageRate(
              usFees,
              { group: size.group, category: p.good.category, dangerous: false },
              day - pile.day,
              date,
            ),
            feet,
            pile.have,
          ) /
          CENT /
          days;
      }
      into(shelf, month, p.sku, () => 0);
      shelf.get(month)?.set(p.sku, (shelf.get(month)?.get(p.sku) ?? 0) + bill);
      into(stock, month, p.sku, () => 0);
      stock.get(month)?.set(p.sku, (stock.get(month)?.get(p.sku) ?? 0) + units / days);
      into(volumeDays, month, p.sku, () => 0);
      volumeDays.get(month)?.set(p.sku, (volumeDays.get(month)?.get(p.sku) ?? 0) + units * feet);
      if (day === b.days - 1)
        left.set(
          p.sku,
          piles.filter((x) => x.have > 0).map((x) => ({ units: x.have, ageDays: day - x.day })),
        );
    }
  }
  events.sort((x, y) => x.day - y.day || (x.order < y.order ? -1 : 1));
  // Bills are caused by something. The truth follows the cause.
  const lastMonth = dayAfter(b.start, b.days - 1).slice(0, 7);
  const brandAds = new Map<string, number>();
  for (const [month, products] of truth) {
    if (month > lastMonth) continue;
    for (const [sku, t] of products) t.shelf += shelf.get(month)?.get(sku) ?? 0;
    for (const bill of b.bills) {
      const weight = (p: Product): number => {
        const t = products.get(p.sku);
        if (!t || t.units === 0) return 0;
        if (bill.cause === 'space') return volumeDays.get(month)?.get(p.sku) ?? 0;
        if (bill.cause === 'units') return t.units;
        // Adverts go where the sales come from, but some products need far more of them than others.
        if (bill.cause === 'brand') return p.brandPull * t.revenue;
        return 1;
      };
      const all = b.products.reduce((a, p) => a + weight(p), 0);
      if (bill.cause === 'brand') brandAds.set(month, (brandAds.get(month) ?? 0) + bill.cents);
      if (all <= 0) continue;
      for (const p of b.products) {
        const t = products.get(p.sku);
        if (t) t.shared[bill.name] = (bill.cents * weight(p)) / all;
      }
    }
  }
  return { business: b, parcel, events, shelf, ads, brandAds, stock, left, truth };
}

/** What the sales of a month really left, in cents, with every late cost in it. */
export const trulyLeft = (t: Truth): number =>
  t.revenue -
  t.refunds -
  t.commission -
  t.delivery -
  t.goods -
  t.duty -
  t.freight -
  t.shelf -
  t.ads -
  t.processing -
  Object.values(t.shared).reduce((a, x) => a + x, 0);

/** What would be missing if the product had not been sold: only the bills that would have stopped. */
export function trulyLost(b: Business, t: Truth): number {
  const stay = b.bills.filter((x) => x.stays).reduce((a, x) => a + (t.shared[x.name] ?? 0), 0);
  return trulyLeft(t) + stay;
}
