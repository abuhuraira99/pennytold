import {
  fulfilment,
  referral,
  refundAdministration,
  type Day,
  type FeeBook,
  type Micros,
  type Parcel,
  type ProductType,
} from '@pennytold/fees';
import { round } from '../money.ts';
import { odds, type Result, type Share } from './results.ts';

/**
 * What a decision would change, with the same honest range as the result it starts from. These are
 * sums about a month like this one. None of them knows the future.
 */
export interface Range {
  readonly best: Micros;
  readonly low: Micros;
  readonly high: Micros;
}
const range = (a: Micros, b: Micros, c: Micros): Range => {
  const s = [a, b, c].sort((x, y) => x - y) as [Micros, Micros, Micros];
  return { best: b, low: s[0], high: s[2] };
};

export interface Dropping {
  /** What the shop would have more (or less) of in a month like this one. */
  readonly change: Range;
  /** In how many of all fair ways of counting the shop has more without it. 0 to 1. */
  readonly betterWithout: number;
  /** Bills that stay, and land on the products that are left. */
  readonly stays: readonly { readonly share: Share; readonly micros: Micros }[];
  readonly stops: readonly { readonly share: Share; readonly micros: Micros }[];
  /** One time: what the stock on the shelf brings in. Null when nobody knows the stock. */
  readonly stock: {
    readonly units: number;
    readonly soldOff: Micros;
    readonly thrownAway: Micros;
    readonly paid: Micros;
  } | null;
}

/**
 * Dropping a product saves only the costs that really stop. Rent doesn't get smaller because a
 * teapot is gone: the other products pay that part from then on.
 */
export function dropping(
  r: Result,
  stock?: { units: number; unitCost: Micros; quickSale: Micros; removal: Micros },
): Dropping | null {
  if (!r.left) return null;
  const stays = r.shares
    .filter((s) => s.bill.stays && s.best > 0)
    .map((share) => ({ share, micros: share.best }));
  const stops = r.shares
    .filter((s) => !s.bill.stays && s.best > 0)
    .map((share) => ({ share, micros: share.best }));
  const stay = stays.reduce((a, s) => a + s.micros, 0);
  // Without it, its result goes away and the staying bills have to be paid by the others.
  return {
    change: range(-(r.left.high + stay), -(r.left.best + stay), -(r.left.low + stay)),
    betterWithout: 1 - (odds(r, -stay) ?? 0.5),
    stays,
    stops,
    stock: stock
      ? {
          units: stock.units,
          soldOff: stock.units * stock.quickSale,
          thrownAway: -stock.units * stock.removal,
          paid: stock.units * stock.unitCost,
        }
      : null,
  };
}

export interface PriceItem {
  readonly parcel: Parcel;
  readonly category: string;
  readonly type: ProductType;
  readonly price: Micros;
}
export interface Repriced {
  /** What one sale leaves more than now. */
  readonly perSale: Micros;
  /** How many sales can be lost before the change isn't worth it. Null when there is no such point. */
  readonly canLose: number | null;
  /** Per month, if as many are sold as before, and if sales move the way `reacts` says. */
  readonly same: Micros;
  readonly reacting: Range;
}
/**
 * Another price. Fees are worked out again for it, because they jump at $10 and $50. How buyers
 * react is unknown, so it is shown for three strengths: for each percent of price, half a percent,
 * one and a half, and three percent of the sales.
 */
export function repricing(
  book: FeeBook,
  r: Result,
  item: PriceItem,
  price: Micros,
  day: Day,
): Repriced | null {
  if (!r.left || r.units === 0) return null;
  const one = (p: Micros) => {
    const f = fulfilment(book, item, p, day).total;
    const c = referral(book, item.category, p, day).fee;
    const back = r.returns.rate;
    // A returned sale gives the price back, keeps part of the commission and costs the delivery.
    return (p - c) * (1 - back) - f - back * refundAdministration(book, item.category, c, day);
  };
  const perSale = round(one(price) - one(item.price));
  const now = r.left.best / r.units;
  const then = now + perSale;
  // Bills that stay don't shrink with fewer sales, so they don't count in what a lost sale costs.
  const stay = r.shares.filter((s) => s.bill.stays).reduce((a, s) => a + s.best, 0) / r.units;
  const move = (price - item.price) / item.price;
  const month = (strength: number) => {
    const units = Math.max(0, r.units * (1 - strength * move));
    return round(units * (then + stay) - r.units * (now + stay));
  };
  const worth = then + stay;
  return {
    perSale,
    canLose: perSale > 0 && worth > 0 ? Math.max(0, Math.min(1, 1 - (now + stay) / worth)) : null,
    same: perSale * r.units,
    reacting: range(month(3), month(1.5), month(0.5)),
  };
}

export interface LessAds {
  /** Money no longer spent in a month. */
  readonly saved: Micros;
  /** The share of sales that may go away before cutting costs more than it saves. */
  readonly canLose: number | null;
}
export function cuttingAds(r: Result, cut: number): LessAds | null {
  if (!r.left || r.units === 0) return null;
  const ads =
    r.shares
      .filter((s) => s.bill.id.startsWith('advert') || /advert/i.test(s.bill.name))
      .reduce((a, s) => a + s.best, 0) - (r.printed.adverts ?? 0);
  const saved = round(ads * cut);
  const worth =
    r.left.best + ads + r.shares.filter((s) => s.bill.stays).reduce((a, s) => a + s.best, 0);
  return { saved, canLose: worth > 0 ? Math.min(1, saved / worth) : null };
}

/** Another box: fees for both, and the storage that goes with the room it takes. */
export function reboxing(
  book: FeeBook,
  r: Result,
  item: PriceItem,
  parcel: Parcel,
  day: Day,
): { perSale: Micros; perMonth: Micros } {
  const fee = (p: Parcel) => fulfilment(book, { ...item, parcel: p }, item.price, day).total;
  const feet = (p: Parcel) => p.sides[0] * p.sides[1] * p.sides[2];
  const shelf = r.shares.find((s) => s.bill.id === 'shelf')?.best ?? 0;
  const less = feet(item.parcel) > 0 ? shelf * (1 - feet(parcel) / feet(item.parcel)) : 0;
  const perSale = fee(item.parcel) - fee(parcel);
  return { perSale, perMonth: round(perSale * r.units + less) };
}

/** A decision as it was made, so that it can be looked at again without changing the memory of it. */
export interface Decision {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly day: Day;
  readonly what: 'keep' | 'drop' | 'price' | 'ads' | 'box' | 'stock';
  readonly note: string;
  /** Per month, as it was expected on that day. */
  readonly expected: Range;
  /** What the product left in the month before. */
  readonly before: Micros;
}
export interface LookBack {
  readonly after: 30 | 60 | 90;
  readonly due: Day;
  /** Null until enough days have passed and the month is finished enough to read. */
  readonly happened: Micros | null;
  readonly inside: boolean | null;
}
export function lookBack(
  d: Decision,
  monthly: (after: 30 | 60 | 90) => Micros | null,
  addDays: (day: Day, n: number) => Day,
): LookBack[] {
  return ([30, 60, 90] as const).map((after) => {
    const left = monthly(after);
    const happened = left === null ? null : left - d.before;
    return {
      after,
      due: addDays(d.day, after),
      happened,
      inside: happened === null ? null : happened >= d.expected.low && happened <= d.expected.high,
    };
  });
}
