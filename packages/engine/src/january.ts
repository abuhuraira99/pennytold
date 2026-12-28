import {
  CENT,
  DOLLAR,
  closing,
  cubicFeet,
  fulfilment,
  packaging,
  percentOf,
  referral,
  refundAdministration,
  returnsProcessing,
  sorted,
  storageBill,
  storageRate,
  type Day,
  type FeeBook,
  type Fulfilment,
  type Micros,
  type Parcel,
  type ProductType,
  type Size,
} from '@pennytold/fees';
import { round } from './money.ts';

/**
 * The January check: what one sale of each product leaves under last year's normal rates, today's
 * rates and the 2027 rates, and what would bring back what was lost.
 */

export interface StockOfAge {
  readonly units: number;
  readonly ageDays: number;
}

export interface CheckItem {
  readonly id: string;
  readonly asin?: string | undefined;
  readonly name: string;
  readonly price: Micros | null;
  readonly parcel: Parcel | null;
  readonly category: string;
  readonly type: ProductType;
  /** Everything it costs to get one unit onto Amazon's shelf. Null means nobody said. */
  readonly cost: Micros | null;
  /** Advertising per sale. Null means it isn't counted. */
  readonly ads: Micros | null;
  /** Share of sales that come back, 0 to 1. Null means it isn't counted. */
  readonly returnRate: number | null;
  readonly unitsPerMonth: number | null;
  readonly stock: readonly StockOfAge[] | null;
  /** Amazon's own estimates, when the file has them. */
  readonly amazonNow?: Micros | null | undefined;
  readonly amazonNext?: Micros | null | undefined;
}

/** The three moments that are compared. All of them are days in the fee tables. */
export interface Moments {
  /** A normal day last year: no holiday rate, fuel surcharge already in. */
  readonly before: Day;
  readonly today: Day;
  /** The first day on which every announced change applies. */
  readonly after: Day;
}
export const MOMENTS_2027 = (today: Day): Moments => ({
  before: '2026-09-30',
  today,
  after: '2027-02-17',
});

/** Without stock figures a unit is taken to wait this long on the shelf. */
export const WAIT_DAYS = 60;
/** A returned unit is taken to be sellable again half of the time. */
export const RETURN_KEEPS = 0.5;

export type Part = 'maker' | 'commission' | 'delivery' | 'shelf' | 'adverts' | 'returns';
/** Printed: from Amazon's rate card or your sheet. Shared: a share of a bill. Assumed: a guess. */
export type Surety = 'printed' | 'shared' | 'assumed';

export interface Sale {
  readonly day: Day;
  readonly price: Micros;
  readonly maker: Micros | null;
  readonly commission: Micros;
  readonly delivery: Fulfilment;
  readonly shelf: Micros;
  readonly shelfSurety: Surety;
  readonly adverts: Micros;
  readonly returns: Micros;
  /** What stays with the seller. Null while the product cost is missing. */
  readonly left: Micros | null;
  /** What stays before the product cost, known even when that cost is missing. */
  readonly beforeCost: Micros;
}

function shelfPerSale(
  book: FeeBook,
  item: CheckItem,
  parcel: Parcel,
  size: Size,
  day: Day,
): { fee: Micros; surety: Surety } {
  const kind = {
    group: size.group,
    category: item.category,
    dangerous: item.type === 'dangerousGoods',
  };
  const feet = cubicFeet(parcel);
  if (item.stock && item.unitsPerMonth && item.unitsPerMonth > 0) {
    const bill = item.stock.reduce(
      (a, s) => a + storageBill(storageRate(book, kind, s.ageDays, day), feet, s.units),
      0,
    );
    return { fee: round(bill / item.unitsPerMonth), surety: 'shared' };
  }
  return {
    fee: storageBill(storageRate(book, kind, WAIT_DAYS / 2, day), feet, WAIT_DAYS / 30),
    surety: 'assumed',
  };
}

/** What one returned unit costs beyond the refund: delivery, the kept commission, and the worn goods. */
function returnLoss(
  book: FeeBook,
  item: CheckItem,
  parcel: Parcel,
  commission: Micros,
  delivery: Micros,
  day: Day,
): Micros {
  const back = returnsProcessing(book, { parcel, category: item.category, type: item.type }, day);
  // For most goods this fee only applies to returns above the category's own limit.
  const share =
    !back.aboveThresholdOnly || back.threshold === null
      ? 1
      : item.returnRate && item.returnRate > 0
        ? Math.max(0, item.returnRate - back.threshold / 100) / item.returnRate
        : 0;
  return (
    delivery +
    refundAdministration(book, item.category, commission, day) +
    round(back.fee * share) +
    round((item.cost ?? 0) * RETURN_KEEPS)
  );
}

export function sale(
  book: FeeBook,
  item: CheckItem,
  day: Day,
  at?: { price?: Micros; parcel?: Parcel },
): Sale | null {
  const price = at?.price ?? item.price;
  const parcel = at?.parcel ?? item.parcel;
  if (price === null || price === undefined || price <= 0 || !parcel) return null;
  const delivery = fulfilment(
    book,
    { parcel, category: item.category, type: item.type },
    price,
    day,
  );
  const commission =
    referral(book, item.category, price, day).fee + closing(book, item.category, day);
  const shelf = shelfPerSale(book, item, parcel, delivery.size, day);
  const adverts = item.ads ?? 0;
  const rate = item.returnRate ?? 0;
  // A sale that comes back brings in nothing, and the kept goods and fees are lost on top.
  const kept = price - commission - delivery.total - (item.cost ?? 0);
  const returns =
    rate > 0
      ? round(rate * (kept + returnLoss(book, item, parcel, commission, delivery.total, day)))
      : 0;
  const beforeCost = price - commission - delivery.total - shelf.fee - adverts - returns;
  return {
    day,
    price,
    maker: item.cost,
    commission,
    delivery,
    shelf: shelf.fee,
    shelfSurety: shelf.surety,
    adverts,
    returns,
    beforeCost,
    left: item.cost === null ? null : beforeCost - item.cost,
  };
}

/** The prices around which a fee jumps, for one category on one day. */
export function priceSteps(book: FeeBook, category: string, day: Day): Micros[] {
  const row = book.find('referral', day)?.rows.find((r) => r.category === category);
  const steps = [10 * DOLLAR - CENT, 50 * DOLLAR];
  if (row?.how === 'wholePrice')
    for (const b of row.brackets as { upTo: string | null }[])
      if (b.upTo !== null) steps.push(Math.round(Number(b.upTo) * DOLLAR));
  return [...new Set(steps)].sort((a, b) => a - b);
}

/** The lowest price from `start` up at which a sale leaves at least `target`. */
export function priceFor(
  book: FeeBook,
  item: CheckItem,
  day: Day,
  target: Micros,
  start: Micros,
): Micros | null {
  const leaves = (p: Micros) => sale(book, item, day, { price: p })?.left ?? null;
  if (leaves(start) === null) return null;
  const top = Math.max(start * 4, 1000 * DOLLAR);
  let low = start;
  for (const end of [...priceSteps(book, item.category, day).filter((s) => s >= start), top]) {
    // Between two steps more price always means more left, so halving finds the first cent.
    if ((leaves(end) ?? -Infinity) >= target) {
      let a = low;
      let b = end;
      while (a < b) {
        const mid = Math.floor((a + b) / 2 / CENT) * CENT;
        if ((leaves(mid) ?? -Infinity) >= target) b = mid;
        else a = mid + CENT;
      }
      return b;
    }
    low = end + CENT;
  }
  return null;
}

/** A lower price that leaves more, because a fee jumps just above it. */
export function betterBelow(
  book: FeeBook,
  item: CheckItem,
  day: Day,
): { price: Micros; more: Micros } | null {
  const now = sale(book, item, day);
  if (!now) return null;
  let best: { price: Micros; more: Micros } | null = null;
  for (const step of priceSteps(book, item.category, day)) {
    if (step >= now.price || step < now.price * 0.85) continue;
    const there = sale(book, item, day, { price: step });
    const more = there ? there.beforeCost - now.beforeCost : 0;
    if (more >= CENT && (!best || more > best.more)) best = { price: step, more };
  }
  return best;
}

/** A side can give way by about this much before it is another product. Weight a little less. */
export const CAN_SHRINK = { side: 0.15, weight: 0.12 } as const;

export type BoxChange = {
  /** What to change: a side of the packed item, or its weight. */
  readonly what: 'shortest' | 'median' | 'longest' | 'weight';
  readonly from: number;
  readonly to: number;
  /** Less to pay per sale, surcharge included. */
  readonly saves: Micros;
  /** The change as a share of what is there now. */
  readonly effort: number;
  readonly parcel: Parcel;
  readonly tier: string;
  readonly weight: string;
};

const downTo = (n: number, step: number) => Math.floor(n / step + 1e-6) * step;
const tidy = (n: number) => Number(n.toFixed(4));

/**
 * The nearest cheaper sizes. Each candidate changes one thing about the parcel, and its fee is
 * worked out with the same calculation as the real one, so an offer that isn't true can't appear.
 */
export function cheaperBoxes(
  book: FeeBook,
  item: CheckItem,
  day: Day,
  limit = CAN_SHRINK,
): BoxChange[] {
  if (!item.parcel || item.price === null) return [];
  const price = item.price;
  const fee = (parcel: Parcel): { total: Micros; f: Fulfilment } => {
    const f = fulfilment(book, { parcel, category: item.category, type: item.type }, price, day);
    return { total: f.total, f };
  };
  const now = fee(item.parcel);
  const [long, mid, short] = sorted(item.parcel);
  const ounces = item.parcel.ounces;
  const make = (l: number, m: number, s: number, oz = ounces): Parcel => ({
    sides: [l, m, s],
    ounces: oz,
  });
  const tries: { what: BoxChange['what']; from: number; to: number; parcel: Parcel }[] = [];
  const side = (what: 'shortest' | 'median' | 'longest', to: number) => {
    const from = what === 'shortest' ? short : what === 'median' ? mid : long;
    if (to <= 0 || to >= from - 1e-6 || (from - to) / from > limit.side) return;
    const t = tidy(to);
    tries.push({
      what,
      from,
      to: t,
      parcel:
        what === 'shortest'
          ? make(long, mid, t)
          : what === 'median'
            ? make(long, t, short)
            : make(t, mid, short),
    });
  };
  for (const r of book.find('sizeTiers', day)?.rows ?? []) {
    if (r.shortestIn) side('shortest', Number(r.shortestIn));
    if (r.medianIn) side('median', Number(r.medianIn));
    if (r.longestIn) side('longest', Number(r.longestIn));
    if (r.lengthPlusGirthIn) side('longest', Number(r.lengthPlusGirthIn) - 2 * (mid + short));
  }
  // The next lower weight steps of the table that is used now.
  const table = book.find('fulfilment', day, { product: item.type, group: now.f.size.group });
  const steps = new Set<number>();
  for (const r of table?.rows ?? []) {
    if (r.tier !== now.f.size.tier) continue;
    if (r.upToOz !== null) steps.add(Number(r.upToOz));
    const s = r.step as { everyOz: string; aboveOz: string } | undefined;
    if (s) {
      const every = Number(s.everyOz);
      const above = Number(s.aboveOz);
      const k = Math.ceil((now.f.size.ounces - above) / every - 1e-7) - 1;
      for (let i = 0; i < 3; i++) if (k - i >= 0) steps.add(above + (k - i) * every);
    }
  }
  steps.add(16); // The small size also has a weight limit.
  for (const w of [...steps]
    .filter((x) => x < now.f.size.ounces - 1e-6)
    .sort((a, b) => b - a)
    .slice(0, 4)) {
    if (!now.f.size.byVolume || ounces > w) {
      const to = w;
      if (
        to < ounces &&
        (ounces - to) / ounces <= limit.weight &&
        now.f.size.volumeOunces <= w + 1e-6
      )
        tries.push({ what: 'weight', from: ounces, to, parcel: make(long, mid, short, to) });
    }
    if (now.f.size.byVolume && ounces <= w) {
      const ratio = w / now.f.size.volumeOunces;
      // Rulers show hundredths of an inch at best, so round down to those.
      side('shortest', downTo(short * ratio, 0.01));
      side('median', downTo(mid * ratio, 0.01));
      side('longest', downTo(long * ratio, 0.01));
    }
  }
  const out: BoxChange[] = [];
  for (const t of tries) {
    const then = fee(t.parcel);
    const saves = now.total - then.total;
    if (saves < 3 * CENT) continue;
    out.push({
      ...t,
      saves,
      effort: (t.from - t.to) / t.from,
      tier: then.f.size.tier,
      weight: then.f.weight,
    });
  }
  out.sort((a, b) => a.effort - b.effort || b.saves - a.saves);
  // A bigger change stays only when it saves more than every smaller one.
  const kept: BoxChange[] = [];
  let most = 0;
  for (const c of out) {
    if (c.saves <= most) continue;
    most = c.saves;
    kept.push(c);
  }
  return kept.slice(0, 4);
}

/** How close the parcel is to a dearer size. Amazon measures again from time to time. */
export function closeCall(
  book: FeeBook,
  item: CheckItem,
  day: Day,
): { what: BoxChange['what']; at: number; limit: number; costs: Micros } | null {
  if (!item.parcel || item.price === null) return null;
  const [long, mid, short] = sorted(item.parcel);
  const f = (parcel: Parcel) =>
    fulfilment(book, { parcel, category: item.category, type: item.type }, item.price ?? 0, day)
      .total;
  const now = f(item.parcel);
  let worst: ReturnType<typeof closeCall> = null;
  const near = (what: BoxChange['what'], at: number, parcel: Parcel, slack: number) => {
    const costs = f(parcel) - now;
    if (costs >= 10 * CENT && (!worst || costs > worst.costs))
      worst = { what, at, limit: at + slack, costs };
  };
  // A sixteenth of an inch is what a bulging lid adds.
  near(
    'shortest',
    short,
    { sides: [long, mid, short + 0.0625], ounces: item.parcel.ounces },
    0.0625,
  );
  near('median', mid, { sides: [long, mid + 0.0625, short], ounces: item.parcel.ounces }, 0.0625);
  near('longest', long, { sides: [long + 0.0625, mid, short], ounces: item.parcel.ounces }, 0.0625);
  near(
    'weight',
    item.parcel.ounces,
    { ...item.parcel, ounces: item.parcel.ounces * 1.02 },
    item.parcel.ounces * 0.02,
  );
  return worst;
}

export interface TwoAtOnce {
  readonly quantity: 2 | 3;
  readonly price: Micros;
  /** More or less left per unit than when sold one by one. */
  readonly perUnit: Micros;
}
/** Since 15 January 2027 an order of two or more pays a lower fee, if the buyer gets 5% off. */
export function twoAtOnce(book: FeeBook, item: CheckItem, day: Day): TwoAtOnce | null {
  const now = sale(book, item, day);
  const row =
    now &&
    book
      .find('multiUnitDiscount', day)
      ?.rows.find(
        (r) =>
          (r.tiers as string[]).includes(now.delivery.size.tier) &&
          now.delivery.size.ounces <= Number(r.upToOz) + 1e-7,
      );
  if (!now || !row) return null;
  const price = Math.floor((now.price * 0.95) / CENT) * CENT;
  const then = sale(book, item, day, { price });
  if (!then) return null;
  let best: TwoAtOnce | null = null;
  for (const quantity of [2, 3] as const) {
    const off = Math.round(Number(row[`qty${quantity}`]) * DOLLAR);
    // The surcharge is a share of the fee, so it shrinks with it.
    const perUnit =
      then.beforeCost +
      off +
      percentOf(
        off,
        String(book.find('surcharge', day)?.rows[0]?.percentOfFulfilmentFee ?? '0'),
        CENT,
      ) -
      now.beforeCost;
    if (perUnit >= CENT && (!best || perUnit > best.perUnit)) best = { quantity, price, perUnit };
  }
  return best;
}

export type Pile = 'nowLosing' | 'alreadyLosing' | 'thinner' | 'fine' | 'cantTell';
export type Missing = 'cost' | 'price' | 'size';

export interface Checked {
  readonly item: CheckItem;
  readonly pile: Pile;
  readonly missing: readonly Missing[];
  readonly before: Sale | null;
  readonly today: Sale | null;
  readonly after: Sale | null;
  /** After minus before, per sale. Known without a product cost too. */
  readonly change: Micros | null;
  /** After minus today, per sale. Until 14 January this includes the end of the holiday rate. */
  readonly changeFromToday: Micros | null;
  readonly perMonth: Micros | null;
  /** The price that brings back what a sale left before. */
  readonly restore: Micros | null;
  readonly breakEven: Micros | null;
  /** What a sale can carry in ads before nothing is left, and that as a share of the price. */
  readonly mostForAds: Micros | null;
  readonly below: { readonly price: Micros; readonly more: Micros } | null;
  readonly boxes: readonly BoxChange[];
  readonly close: ReturnType<typeof closeCall>;
  readonly pair: TwoAtOnce | null;
  /** The monthly shelf bill for old stock, before and from February. Null without stock ages. */
  readonly oldStock: {
    readonly units: number;
    readonly before: Micros;
    readonly after: Micros;
  } | null;
  readonly wrapping: Micros;
  readonly amazon: 'agrees' | 'differs' | 'absent';
}

/** A sale that keeps nine tenths of what it kept, and at least a twentieth of the price, is fine. */
export const FINE_KEEPS = 0.9;
export const FINE_LEAST = 0.05;

export function pileOf(before: Micros | null, after: Micros | null, price: Micros): Pile {
  if (before === null || after === null) return 'cantTell';
  // A sale that left nothing before didn't make money, so nothing was taken from it.
  if (after < 0) return before < CENT ? 'alreadyLosing' : 'nowLosing';
  if (after >= before) return 'fine';
  return after >= before * FINE_KEEPS && after >= price * FINE_LEAST ? 'fine' : 'thinner';
}

const within = (a: Micros, b: Micros | null | undefined) =>
  b !== null && b !== undefined && Math.abs(a - b) <= CENT;

export function check(book: FeeBook, item: CheckItem, moments: Moments): Checked {
  const missing: Missing[] = [];
  if (item.price === null || item.price <= 0) missing.push('price');
  if (!item.parcel) missing.push('size');
  if (item.cost === null) missing.push('cost');
  const before = sale(book, item, moments.before);
  const today = sale(book, item, moments.today);
  const after = sale(book, item, moments.after);
  const pile =
    missing.length > 0
      ? 'cantTell'
      : pileOf(before?.left ?? null, after?.left ?? null, item.price ?? 0);
  const change = before && after ? after.beforeCost - before.beforeCost : null;
  const price = item.price ?? 0;
  const losing = after?.left !== null && after?.left !== undefined && after.left < 0;
  const wanted = before?.left ?? null;
  const jan = fulfilmentOn(book, item, '2027-01-20');
  const amazon =
    item.amazonNow === null || item.amazonNow === undefined || !today
      ? 'absent'
      : (within(today.delivery.total, item.amazonNow) ||
            within(today.delivery.fee, item.amazonNow)) &&
          (item.amazonNext === null ||
            item.amazonNext === undefined ||
            (jan !== null &&
              (within(jan.total, item.amazonNext) || within(jan.fee, item.amazonNext))))
        ? 'agrees'
        : 'differs';
  const old = item.stock?.filter((s) => s.ageDays > 180) ?? [];
  const oldBill = (day: Day) =>
    !item.parcel || !after
      ? 0
      : old.reduce(
          (a, s) =>
            a +
            storageBill(
              storageRate(
                book,
                {
                  group: after.delivery.size.group,
                  category: item.category,
                  dangerous: item.type === 'dangerousGoods',
                },
                s.ageDays,
                day,
              ),
              cubicFeet(item.parcel as Parcel),
              s.units,
            ),
          0,
        );
  return {
    item,
    pile,
    missing,
    before,
    today,
    after,
    change,
    changeFromToday: today && after ? after.beforeCost - today.beforeCost : null,
    perMonth:
      change !== null && item.unitsPerMonth !== null ? round(change * item.unitsPerMonth) : null,
    restore:
      wanted !== null && wanted > 0 && change !== null && change < 0
        ? priceFor(book, item, moments.after, wanted, price)
        : null,
    breakEven: losing ? priceFor(book, item, moments.after, 0, price) : null,
    mostForAds:
      after?.left === null || after?.left === undefined
        ? null
        : Math.max(0, after.left + after.adverts),
    below: betterBelow(book, item, moments.after),
    boxes: cheaperBoxes(book, item, moments.after),
    close: closeCall(book, item, moments.after),
    pair: twoAtOnce(book, item, moments.after),
    oldStock: old.length
      ? {
          units: old.reduce((a, s) => a + s.units, 0),
          before: oldBill('2027-01-31'),
          after: oldBill('2027-02-01'),
        }
      : null,
    wrapping: after ? packaging(book, after.delivery.size, moments.after) : 0,
    amazon,
  };
}

function fulfilmentOn(book: FeeBook, item: CheckItem, day: Day): Fulfilment | null {
  return item.parcel && item.price
    ? fulfilment(
        book,
        item as { parcel: Parcel; category: string; type: ProductType },
        item.price,
        day,
      )
    : null;
}

/**
 * Amazon's file doesn't say whether an item counts as clothing or as dangerous goods. When it has
 * Amazon's own fee for today, the type that gives exactly that fee is the right one.
 */
export function typeFromFee(
  book: FeeBook,
  item: { parcel: Parcel; category: string; price: Micros },
  amazonFee: Micros,
  today: Day,
): ProductType | null {
  const order: ProductType[] =
    item.category === 'Clothing and Accessories'
      ? ['apparel', 'nonApparel', 'dangerousGoods']
      : ['nonApparel', 'dangerousGoods', 'apparel'];
  for (const type of order) {
    const f = fulfilment(book, { ...item, type }, item.price, today);
    if (within(f.total, amazonFee) || within(f.fee, amazonFee)) return type;
  }
  return null;
}

export interface Tally {
  readonly count: number;
  readonly piles: Readonly<Record<Pile, number>>;
  /** Of those the new fees push under, the ones that are under today as well, because of the holiday rate. */
  readonly underToday: number;
  /** Together over a month, for products whose sales are known. */
  readonly perMonth: Micros;
  readonly withSales: number;
  readonly amazonAgrees: number;
  readonly amazonDiffers: number;
}
export function tally(list: readonly Checked[]): Tally {
  const piles: Record<Pile, number> = {
    nowLosing: 0,
    alreadyLosing: 0,
    thinner: 0,
    fine: 0,
    cantTell: 0,
  };
  let perMonth = 0;
  let withSales = 0;
  let amazonAgrees = 0;
  let amazonDiffers = 0;
  let underToday = 0;
  for (const c of list) {
    piles[c.pile]++;
    if (c.pile === 'nowLosing' && (c.today?.left ?? 0) < 0) underToday++;
    if (c.perMonth !== null) {
      perMonth += c.perMonth;
      withSales++;
    }
    if (c.amazon === 'agrees') amazonAgrees++;
    if (c.amazon === 'differs') amazonDiffers++;
  }
  return {
    count: list.length,
    piles,
    underToday,
    perMonth,
    withSales,
    amazonAgrees,
    amazonDiffers,
  };
}
