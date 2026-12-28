import { shareOut, toMicros, type Cents, type Micros } from '../money.ts';
import { chance, quantile } from './chance.ts';
import { costOfSales, type Batch, type CostOfSales } from './costs.ts';
import {
  billMissing,
  forecastReturns,
  learnDelay,
  shopRate,
  type ReturnsForecast,
} from './later.ts';
import { dayNumber, dayText } from './ledger.ts';
import { daysIn, type Cell, type Months } from './months.ts';
import type { Place } from './places.ts';

/** Fair ways to share a bill. */
export type Key = 'sales' | 'units' | 'bulk' | 'space' | 'equal';
export type Kind = 'measured' | 'shared' | 'assumed';

/** A real bill that covers many products. */
export interface Bill {
  readonly id: string;
  readonly name: string;
  readonly month: string;
  /** What it cost, as a positive number. */
  readonly cents: Cents;
  /** Reasonable ways to share it, the most fitting one first. */
  readonly keys: readonly Key[];
  /** Exact shares, when a report says them. Then nothing is a guess. */
  readonly exact?: ReadonlyMap<string, Cents> | undefined;
  /** It would have to be paid with one product less, too. */
  readonly stays: boolean;
  /** How far a product's true part may lie from any of the ways. */
  readonly loose: number;
  /** Taken out of a payout by the marketplace, so the owner never pays it by hand. */
  readonly fromPayout?: boolean | undefined;
  /** The bill hasn't come yet and this is what it will probably be. */
  readonly expected?: boolean | undefined;
  /**
   * The whole bill, when `cents` is only the part that belongs to the sales in the files. The rest
   * waits for the sales that are still held back.
   */
  readonly whole?: Cents | undefined;
}

export interface ProductFacts {
  readonly sku: string;
  readonly name: string;
  readonly cubicFeet: number | null;
  /** Average units on the shelf, per month. */
  readonly onShelf?: ReadonlyMap<string, number> | undefined;
  /** Share of returned units that could be sold again, when a returns report says so. */
  readonly resold?: number | undefined;
}
export interface Shop {
  readonly months: Months;
  readonly products: ReadonlyMap<string, ProductFacts>;
  readonly batches: readonly Batch[];
  readonly bills: readonly Bill[];
  /** What the files know up to. */
  readonly today: string;
  /**
   * The end of the last payout. Amazon lets go of the money for a sale about a week after it was
   * delivered, so the newest sales are missing from the files. Left out, nothing is held back.
   */
  readonly paidUntil?: string | undefined;
  /** Stretches of days between two payouts for which no payout is there. */
  readonly missing?: readonly PayoutGap[] | undefined;
}
export interface PayoutGap {
  readonly from: string;
  readonly to: string;
}
/** A sale is paid out up to this many days after it was made: on the way, then held for a week. */
const PAID_WITHIN = 13;
/** The missing payouts that would have shown sales of this month. */
export function missingIn(shop: Pick<Shop, 'missing'>, month: string): PayoutGap[] {
  const first = dayNumber(`${month}-01`);
  const last = first + daysIn(month) - 1;
  return (shop.missing ?? []).filter(
    (g) => dayNumber(g.from) - PAID_WITHIN <= last && dayNumber(g.to) > first,
  );
}

/** Something nobody measured, with its likely limits. */
export interface Guess {
  readonly id: 'toCome' | 'resold' | 'cost' | `bill:${string}`;
  readonly best: number;
  readonly low: number;
  readonly high: number;
}
export interface Share {
  readonly bill: Bill;
  readonly best: Micros;
  readonly by: Readonly<Partial<Record<Key, Micros>>>;
  readonly kind: Kind;
}
export type Verdict = 'makes' | 'loses' | 'depends' | 'cantTell';
export interface Reason {
  /** The one thing the answer hangs on. */
  readonly id: Guess['id'];
  /** The value at which nothing is left. For returns a rate, for a bill the cents per sale. */
  readonly turnsAt: number | null;
  /** The amount of money for the month that this one question can move. */
  readonly swing: Micros;
  /** It can turn the answer by itself. */
  readonly alone: boolean;
}
export interface Result {
  readonly sku: string;
  readonly month: string;
  readonly units: number;
  /** Money the file shows for these sales, by place, in micros of the whole month. */
  readonly printed: Readonly<Partial<Record<Place, Micros>>>;
  readonly cost: CostOfSales;
  /** Cost of the sold units, or null when any of it is missing. */
  readonly goods: Micros | null;
  /** What returned goods that can be sold again are worth. */
  readonly goodsBack: Micros;
  readonly shares: readonly Share[];
  readonly returns: ReturnsForecast;
  /** What returns that haven't arrived will probably take. */
  readonly toCome: Micros;
  /** For the whole month, micros. */
  readonly left: { readonly best: Micros; readonly low: Micros; readonly high: Micros } | null;
  /** The drawn results from worst to luckiest in 20 equal steps. Empty while the cost is missing. */
  readonly steps: readonly Micros[];
  readonly verdict: Verdict;
  readonly reasons: readonly Reason[];
  readonly mix: { readonly measured: Micros; readonly shared: Micros; readonly assumed: Micros };
}

const DRAWS = 400;
/** How often a product turns out to have no part in a bill that can't be traced. */
const NOTHING = 0.2;
/**
 * The drawn range alone held 8 times out of 10 on the tuning businesses, because files never tell
 * everything. These two numbers widen it to the 9 times it promises. They were set on the tuning
 * set only. How they do on businesses that were not used is in docs/measurements.md.
 */
const EDGE = 0.035;
const AIR = 0.01;
/**
 * A bill for the whole month is cut to the sales in the files. How large that part should be hangs on
 * the sales still to come, and before a holiday the pace so far says little about them. As a share of
 * the part: `cut` always, and `ahead` for as much of the month as nobody has seen.
 */
export const PART = { cut: 0.09, ahead: 0.35 } as const;
export const partOff = (b: Pick<Bill, 'cents' | 'whole'>): number =>
  b.whole ? PART.cut + PART.ahead * (1 - b.cents / b.whole) : 0;
/** Limits of the share of returned goods that can be sold again, when nobody knows it. */
export const RESOLD = { best: 0.5, low: 0.15, high: 0.85 } as const;

interface Work {
  cell: Cell;
  printed: Partial<Record<Place, Micros>>;
  sum: Micros;
  cost: CostOfSales;
  goods: Micros | null;
  unitCost: Micros;
  forecast: ReturnsForecast;
  /** What one more refund takes, before the value of the goods. */
  perReturn: Micros;
  resold: { best: number; low: number; high: number; known: boolean };
  keys: Record<Key, number>;
}

/** The results of all products for one month. */
/** The name of the row that carries bills of a month in which nothing was sold. */
export const THE_SHOP = '(the shop itself)';

export function results(shop: Shop, month: string, asOf = shop.today): Result[] {
  const { months } = shop;
  const today = dayNumber(asOf);
  // Refunds are only seen up to the end of the last payout, however late it is today.
  const known = shop.paidUntil ? Math.min(today, dayNumber(shop.paidUntil) - 1) : today;
  const bills = [...allBills(shop, month, today)].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const found = months.cells.get(month);
  if (!found && bills.length === 0) return [];
  const row = new Map<string, Cell>(found ?? []);
  // A product can have cost money in a month without a single sale.
  for (const b of bills)
    for (const [sku, c] of b.exact ?? [])
      if (c !== 0 && !row.has(sku)) row.set(sku, { sku, month, units: 0, returned: 0, by: {} });
  // With no sales at all there is nothing to split a bill by. It still has to be paid.
  if (bills.some((b) => !b.exact) && ![...row.values()].some((c) => c.units > 0))
    row.set(THE_SHOP, { sku: THE_SHOP, month, units: 0, returned: 0, by: {} });
  const delay = learnDelay(
    [...months.sales.back.values()].flat().filter(([, on]) => on <= known),
    known,
  );
  const rate = shopRate(months, known, delay);
  const work: Work[] = [];
  // Always in the same order, so that the order of the files changes nothing.
  for (const cell of [...row.values()].sort((a, b) => (a.sku < b.sku ? -1 : 1))) {
    const facts = shop.products.get(cell.sku);
    const printed: Partial<Record<Place, Micros>> = {};
    let sum = 0;
    for (const [place, cents] of Object.entries(cell.by) as [Place, Cents][]) {
      printed[place] = toMicros(cents);
      sum += toMicros(cents);
    }
    const cost = costOfSales(
      shop.batches,
      months.sales,
      cell.sku,
      month,
      today,
      facts?.resold ?? RESOLD.best,
    );
    const forecast = forecastReturns(months, cell.sku, month, known, delay, rate);
    const units = Math.max(1, cell.units);
    const price = (printed.price ?? 0) / units;
    // Commission of units that came back was returned, so use the part per kept unit.
    const keptUnits = Math.max(1, cell.units - cell.returned);
    const commission = -(printed.commission ?? 0) / keptUnits;
    const sellable = facts?.resold;
    const feet = facts?.cubicFeet ?? null;
    work.push({
      cell,
      printed,
      sum,
      cost,
      forecast,
      goods: cost.missing > 0 || (cost.known === 0 && cell.units > 0) ? null : cost.total,
      unitCost: cost.known > 0 ? cost.total / cost.known : 0,
      perReturn: price - commission + Math.min(commission * 0.2, 5_000_000),
      resold:
        sellable !== undefined
          ? { best: sellable, low: sellable, high: sellable, known: true }
          : { ...RESOLD, known: false },
      keys: {
        sales: Math.max(0, cell.by.price ?? 0),
        units: cell.units,
        bulk: feet === null ? 0 : feet * cell.units,
        space: feet === null ? 0 : feet * (facts?.onShelf?.get(month) ?? cell.units),
        equal: cell.units > 0 || cell.sku === THE_SHOP ? 1 : 0,
      },
    });
  }
  const total = { sales: 0, units: 0, bulk: 0, space: 0, equal: 0 } as Record<Key, number>;
  for (const w of work) for (const k of Object.keys(total) as Key[]) total[k] += w.keys[k];

  // Best shares: the most fitting way, and every penny of the bill given out.
  const parts = bills.map((bill) => {
    const usable = bill.keys.filter((k) => total[k] > 0);
    const keys =
      usable.length > 0
        ? usable
        : (['sales', 'units', 'equal'] as const).filter((k) => total[k] > 0).slice(0, 1);
    const main = keys[0];
    const whole = toMicros(bill.cents);
    const best = bill.exact
      ? work.map((w) => toMicros(bill.exact?.get(w.cell.sku) ?? 0))
      : ((main
          ? shareOut(
              whole,
              work.map((w) => w.keys[main]),
            )
          : null) ?? work.map(() => 0));
    return { bill, keys, whole, best };
  });

  // Possible worlds. All products are drawn together, because what one doesn't pay another does.
  // Every product has a chance of its own, so another product in the files doesn't move its range.
  const dice = chance(month);
  const own = work.map((w) => chance(`${month}|${w.cell.sku}`));
  const drawn = work.map(() => new Float64Array(DRAWS));
  const weights = new Float64Array(work.length);
  const running = bills.some((b) => b.whole);
  for (let d = 0; d < DRAWS; d++) {
    // One guess about the rest of the month for all bills. Nine times out of ten it lies within `partOff`.
    const rest = running ? dice.bell() / 1.645 : 0;
    parts.forEach(({ bill, keys, whole, best }) => {
      if (bill.exact) {
        if (bill.whole)
          for (let i = 0; i < work.length; i++)
            (drawn[i] as Float64Array)[d]! -= (best[i] ?? 0) * partOff(bill) * rest;
        return;
      }
      if (keys.length === 0) return;
      // Which way of sharing is right? Mostly the fitting one, sometimes a mix.
      const pull = keys.map((_, i) => dice.gamma(i === 0 ? 1.6 : 0.5));
      const all = pull.reduce((a, b) => a + b, 0) || 1;
      let sum = 0;
      for (let i = 0; i < work.length; i++) {
        const w = work[i] as Work;
        const one = own[i] as (typeof own)[number];
        let x = 0;
        keys.forEach((k, j) => (x += ((pull[j] ?? 0) / all) * (w.keys[k] / total[k])));
        // A bill nobody can trace may have nothing at all to do with a product.
        x *= bill.loose >= 0.5 && one.next() < NOTHING ? 0 : Math.exp(bill.loose * one.bell());
        weights[i] = x;
        sum += x;
      }
      const size =
        (bill.expected ? whole * Math.exp(0.18 * dice.bell()) : whole) * (1 + partOff(bill) * rest);
      if (sum > 0)
        for (let i = 0; i < work.length; i++)
          (drawn[i] as Float64Array)[d]! -= (size * (weights[i] as number)) / sum;
    });
    for (let i = 0; i < work.length; i++) {
      const w = work[i] as Work;
      const one = own[i] as (typeof own)[number];
      const r = w.resold.known
        ? w.resold.best
        : w.resold.low + (w.resold.high - w.resold.low) * between(one.next(), one.next());
      const more =
        w.forecast.exposureLeft > 0
          ? one.poisson((one.gamma(w.forecast.shape) / w.forecast.scale) * w.forecast.exposureLeft)
          : 0;
      // Returned units go back to an unknown batch, bills are rounded. Small, and never quite zero.
      const dust = (0.012 * (w.goods ?? 0) + 0.003 * Math.abs(w.sum)) * one.bell();
      const wrong =
        w.cost.guessed > 0
          ? (w.goods ?? 0) * (w.cost.guessed / Math.max(1, w.cost.known)) * 0.12 * one.bell()
          : 0;
      (drawn[i] as Float64Array)[d]! +=
        r * w.unitCost * (w.cell.returned + more) - more * w.perReturn - wrong + dust;
    }
  }

  return work.map((w, i) => {
    const shares: Share[] = parts.map(({ bill, keys, whole, best }) => ({
      bill,
      best: best[i] ?? 0,
      by: bill.exact
        ? {}
        : Object.fromEntries(keys.map((k) => [k, (whole * w.keys[k]) / total[k]])),
      kind: bill.expected ? 'assumed' : bill.exact ? 'measured' : 'shared',
    }));
    const shared = shares.reduce((a, s) => a + s.best, 0);
    const exact = shares.filter((s) => s.bill.exact).reduce((a, s) => a + s.best, 0);
    const toCome = Math.round(w.forecast.toCome * (w.perReturn - w.resold.best * w.unitCost));
    const goodsBack = Math.round(w.resold.best * w.unitCost * w.cell.returned);
    const mix = {
      measured: Math.abs(w.goods ?? 0) + Math.abs(w.sum - (w.printed.price ?? 0)) + exact,
      shared: shares.filter((s) => s.kind === 'shared').reduce((a, s) => a + s.best, 0),
      assumed:
        Math.abs(toCome) +
        goodsBack +
        shares.filter((s) => s.kind === 'assumed').reduce((a, s) => a + s.best, 0),
    };
    const base = {
      sku: w.cell.sku,
      month,
      units: w.cell.units,
      printed: w.printed,
      cost: w.cost,
      goods: w.goods,
      goodsBack,
      shares,
      returns: w.forecast,
      toCome,
      mix,
    };
    if (w.goods === null)
      return { ...base, left: null, steps: [], verdict: 'cantTell' as const, reasons: [] };
    const best = w.sum - w.goods + goodsBack - toCome - shared;
    const sorted = (drawn[i] as Float64Array).map((x) => x + w.sum - (w.goods ?? 0) - exact).sort();
    const air = AIR * Math.abs(w.printed.price ?? 0);
    const low = Math.min(best, Math.round(quantile(sorted, EDGE) - air));
    const high = Math.max(best, Math.round(quantile(sorted, 1 - EDGE) + air));
    const { worst, luckiest, reasons } = press(w, shares, best);
    const verdict: Verdict =
      Math.min(low, worst) >= 0 ? 'makes' : Math.max(high, luckiest) < 0 ? 'loses' : 'depends';
    return {
      ...base,
      left: { best, low, high },
      steps: Array.from({ length: 21 }, (_, k) => Math.round(quantile(sorted, k / 20))),
      verdict,
      reasons: verdict === 'depends' ? reasons : reasons.filter((r) => r.swing > 0),
    };
  });
}
/** In how many of ten fair ways of counting does at least `line` stay? From 0 to 1. */
export function odds(r: Pick<Result, 'steps'>, line: Micros = 0): number | null {
  const n = r.steps.length;
  if (n < 2) return null;
  if (line <= (r.steps[0] ?? 0)) return 1;
  if (line > (r.steps[n - 1] ?? 0)) return 0;
  for (let i = 1; i < n; i++) {
    const a = r.steps[i - 1] ?? 0;
    const b = r.steps[i] ?? 0;
    if (line <= b) return 1 - (i - 1 + (b > a ? (line - a) / (b - a) : 1)) / (n - 1);
  }
  return 0;
}
const between = (a: number, b: number): number => (a + b) / 2;

/** Moves each unknown to both of its limits and sees whether the answer turns. */
function press(
  w: Work,
  shares: readonly Share[],
  best: Micros,
): { worst: Micros; luckiest: Micros; reasons: Reason[] } {
  let worst = best;
  let luckiest = best;
  const reasons: Reason[] = [];
  const add = (id: Reason['id'], down: Micros, up: Micros, turnsAt: number | null) => {
    // `down` and `up` are what the result would lose or gain at the limits of this one question.
    worst -= down;
    luckiest += up;
    if (down + up <= 0) return;
    reasons.push({
      id,
      swing: down + up,
      alone: best >= 0 ? best - down < 0 : best + up >= 0,
      turnsAt,
    });
  };
  for (const s of shares) {
    const ways = Object.values(s.by);
    if (s.bill.exact || ways.length === 0) continue;
    const most = Math.max(...ways, s.best);
    const least = Math.min(...ways, s.best);
    const each = Math.max(1, w.cell.units);
    add(`bill:${s.bill.id}`, most - s.best, s.best - least, Math.round((s.best + best) / each));
  }
  const f = w.forecast;
  const perReturn = w.perReturn - w.resold.best * w.unitCost;
  if (f.exposureLeft > 0.5) {
    // Eight times out of ten the number still to come lies between these two.
    const spread = 1.28 * Math.sqrt(f.toCome + (f.toCome * f.exposureLeft) / f.scale);
    const fewer = Math.max(0, f.toCome - spread);
    const more = f.toCome + spread;
    const sold = Math.max(1, w.cell.units);
    const turns = perReturn > 0 ? (f.arrived + f.toCome + best / perReturn) / sold : null;
    add(
      'toCome',
      (more - f.toCome) * perReturn,
      (f.toCome - fewer) * perReturn,
      turns !== null && turns >= 0 && turns <= 1 ? turns : null,
    );
  }
  const back = (w.cell.returned + f.toCome) * w.unitCost;
  if (!w.resold.known && back > 0) {
    const turns = w.resold.best - best / back;
    add(
      'resold',
      (w.resold.best - w.resold.low) * back,
      (w.resold.high - w.resold.best) * back,
      turns >= 0 && turns <= 1 ? turns : null,
    );
  }
  if (w.cost.guessed > 0 && w.goods) {
    const off = w.goods * (w.cost.guessed / Math.max(1, w.cost.known)) * 0.15;
    add('cost', off, off, null);
  }
  reasons.sort((a, b) => Number(b.alone) - Number(a.alone) || b.swing - a.swing);
  return { worst, luckiest, reasons };
}

/** Days before the end of a payout on which some sales may still be held back. */
const HOLD = 12;
export interface Seen {
  /** Units of the month that are in the files. */
  readonly units: number;
  /** Units that were probably sold and aren't in any file yet, up to the last payout. */
  readonly held: number;
  /** The seen part of the sales up to the last payout, and of the whole month. 0 to 1. */
  readonly soFar: number;
  readonly ofMonth: number;
}
/**
 * How much of a month's sales can be seen? The pace of the four weeks before the held days says how
 * many there should be. When nothing is missing, or it can't be told, everything is seen.
 */
export function seenSales(shop: Shop, month: string): Seen {
  const first = dayNumber(`${month}-01`);
  const last = first + daysIn(month) - 1;
  const daily = new Map<number, number>();
  for (const days of shop.months.sales.sold.values())
    for (const [d, n] of days) daily.set(d, (daily.get(d) ?? 0) + n);
  const sum = (a: number, z: number) => {
    let s = 0;
    for (let d = a; d <= z; d++) s += daily.get(d) ?? 0;
    return s;
  };
  const units = sum(first, last);
  const all: Seen = { units, held: 0, soFar: 1, ofMonth: 1 };
  if (!shop.paidUntil) return all;
  const end = dayNumber(shop.paidUntil);
  const sure = end - HOLD;
  if (last <= sure) return all;
  if (units === 0) {
    // Everything of this month is still held back, so none of its bills count yet.
    const from = Math.max(sure - 27, Math.min(...daily.keys(), sure));
    const before = sum(from, sure);
    if (before === 0 || first <= sure) return all;
    const each = before / Math.max(1, sure - from + 1);
    return {
      units,
      held: each * Math.max(0, Math.min(last, end - 1) - first + 1),
      soFar: 0,
      ofMonth: 0,
    };
  }
  const start = Math.max(sure - 27, Math.min(...daily.keys()));
  const days = sure - start + 1;
  if (days < 10) return all;
  const pace = sum(start, sure) / days;
  const open = Math.max(first, sure + 1);
  const until = Math.min(last, end - 1);
  const should = pace * Math.max(0, until - open + 1);
  const here = sum(open, until);
  const missing = should - here;
  // A slow week isn't a held week. It has to be more than chance.
  const held = missing > Math.max(2 * Math.sqrt(should), 0.08 * should) ? missing : 0;
  const later = pace * Math.max(0, last - Math.max(until, open - 1));
  return {
    units,
    held,
    soFar: units / (units + held),
    ofMonth: units / (units + held + later),
  };
}

/** Units per day that were probably sold in the last days before the end of a payout and aren't in it. */
export function heldSales(shop: Shop): { day: string; units: number }[] {
  if (!shop.paidUntil) return [];
  const end = dayNumber(shop.paidUntil);
  const sure = end - HOLD;
  const daily = new Map<number, number>();
  for (const days of shop.months.sales.sold.values())
    for (const [d, n] of days) daily.set(d, (daily.get(d) ?? 0) + n);
  let before = 0;
  for (let d = sure - 27; d <= sure; d++) before += daily.get(d) ?? 0;
  const pace = before / 28;
  const out: { day: string; units: number }[] = [];
  for (let d = sure + 1; d < end; d++) {
    const units = pace - (daily.get(d) ?? 0);
    if (units > 0) out.push({ day: dayText(d), units });
  }
  const all = out.reduce((a, x) => a + x.units, 0);
  return all > 2 * Math.sqrt(pace * HOLD) ? out : [];
}

/**
 * The bills of a month. While sales are held back, each bill counts with the part that belongs to
 * the sales in the files, or the few that are here would carry everything.
 */
export function allBills(shop: Shop, month: string, today: number): Bill[] {
  const bills = wholeBills(shop, month, today);
  const seen = seenSales(shop, month);
  if (seen.ofMonth === 1) return bills;
  return bills.map((b) => {
    // Adverts and fees in a payout run up to its end. Rent and freight are for the whole month.
    const part = (b.fromPayout || b.exact) && !b.expected ? seen.soFar : seen.ofMonth;
    if (part === 1) return b;
    return {
      ...b,
      whole: b.cents,
      cents: Math.round(b.cents * part),
      ...(b.exact ? { exact: cut(b.exact, Math.round(b.cents * part)) } : {}),
    };
  });
}
/** Exact shares made smaller together, so that they still add up to the bill. */
function cut(exact: ReadonlyMap<string, Cents>, cents: Cents): Map<string, Cents> {
  const names = [...exact.keys()];
  const parts = shareOut(
    cents,
    [...exact.values()].map((c) => Math.max(0, c)),
  );
  return new Map(names.map((n, i) => [n, parts?.[i] ?? 0]));
}
function wholeBills(shop: Shop, month: string, today: number): Bill[] {
  const out: Bill[] = shop.bills.filter((b) => b.month === month);
  const named = new Set(out.map((b) => b.id));
  const fromPool = (
    id: string,
    place: Place,
    name: string,
    keys: readonly Key[],
    loose: number,
    stays: boolean,
  ) => {
    if (named.has(id)) return;
    const cents = shop.months.pool
      .filter((p) => p.month === month && p.place === place)
      .reduce((a, p) => a + p.cents, 0);
    // A credit is a bill below zero. It is shared in the same way.
    if (cents !== 0)
      out.push({ id, name, month, cents: -cents, keys, stays, loose, fromPayout: true });
  };
  fromPool('shelf', 'shelf', 'Storage at Amazon', ['space', 'bulk', 'units'], 0.12, false);
  fromPool('oldStock', 'oldStock', 'Storage for old stock', ['space', 'bulk'], 0.5, false);
  fromPool('adverts', 'adverts', 'Adverts', ['sales', 'units'], 0.55, false);
  fromPool('plan', 'plan', 'Amazon’s monthly plan', ['sales', 'equal', 'units'], 0.1, true);
  fromPool('inbound', 'inbound', 'Sending stock in', ['bulk', 'units'], 0.25, false);
  fromPool('deals', 'deals', 'Deals and coupons', ['sales', 'units'], 0.5, false);
  fromPool('removal', 'removal', 'Taking stock back', ['units', 'bulk'], 0.7, false);
  // Whatever else came without a product still belongs to the month.
  fromPool('price', 'price', 'Sales without a product', ['sales', 'units'], 0.9, false);
  fromPool('extras', 'extras', 'Shipping paid by customers', ['units', 'sales'], 0.9, false);
  fromPool('discount', 'discount', 'Discounts', ['sales', 'units'], 0.9, false);
  fromPool('refund', 'refund', 'Refunds without a product', ['sales', 'units'], 0.9, false);
  fromPool('commission', 'commission', 'Fees without a product', ['sales', 'units'], 0.9, false);
  fromPool('kept', 'kept', 'Commission kept on refunds', ['sales', 'units'], 0.9, false);
  fromPool('delivery', 'delivery', 'Delivery without a product', ['units', 'bulk'], 0.9, false);
  fromPool('returnsFee', 'returnsFee', 'Handling of returns', ['units', 'sales'], 0.9, false);
  fromPool('lowStock', 'lowStock', 'Fee for running low', ['units', 'sales'], 0.9, false);
  fromPool('madeGood', 'madeGood', 'Paid back by Amazon', ['units', 'sales'], 0.9, false);
  fromPool('exchange', 'exchange', 'Exchange', ['sales', 'units'], 0.9, false);
  for (const [place, id, name, keys, loose] of [
    ['shelf', 'shelf', 'Storage at Amazon', ['space', 'bulk', 'units'], 0.12],
    ['adverts', 'adverts', 'Adverts', ['sales', 'units'], 0.55],
  ] as const) {
    if (out.some((b) => b.id === id)) continue;
    const m = billMissing(shop.months, month, place, today);
    if (m && m.likely < 0)
      out.push({
        id,
        name,
        month,
        cents: -m.likely,
        keys,
        stays: false,
        loose,
        expected: true,
        fromPayout: true,
      });
  }
  return out;
}

export interface Finished {
  /** 0 to 1: how much of the late money of this month has arrived. */
  readonly share: number;
  readonly refundsToCome: number;
  readonly toCome: Micros;
  readonly billsToCome: readonly Bill[];
  /** Sales that were probably made and aren't in a payout yet. */
  readonly held: number;
  /** Days without a payout that hold sales of this month. Then the month isn't whole, whatever `share` says. */
  readonly missing: readonly PayoutGap[];
}
export function finished(
  shop: Shop,
  month: string,
  list: readonly Result[],
  asOf = shop.today,
): Finished {
  // Only what was really taken off somewhere. A product without a cost has no result to take it off.
  const known = list.filter((r) => r.left !== null);
  const toCome = known.reduce((a, r) => a + r.toCome, 0);
  const refundsToCome = known.reduce((a, r) => a + r.returns.toCome, 0);
  const billsToCome = allBills(shop, month, dayNumber(asOf)).filter((b) => b.expected);
  const late = billsToCome.reduce((a, b) => a + toMicros(b.cents), 0) + Math.max(0, toCome);
  // Only money that comes late says how finished a month is. Rent and adverts are there on time.
  const here =
    list.reduce((a, r) => a + Math.abs(r.printed.refund ?? 0), 0) +
    allBills(shop, month, dayNumber(asOf))
      .filter((b) => !b.expected && (b.id === 'shelf' || b.id === 'oldStock'))
      .reduce((a, b) => a + toMicros(b.cents), 0);
  const running = dayNumber(asOf) < dayNumber(`${month}-01`) + daysIn(month);
  const seen = seenSales(shop, month);
  const share = (late + here > 0 ? here / (late + here) : 1) * seen.soFar;
  return {
    share: running
      ? Math.min(share, (dayNumber(asOf) - dayNumber(`${month}-01`) + 1) / daysIn(month))
      : share,
    refundsToCome,
    toCome,
    billsToCome,
    held: seen.held,
    missing: missingIn(shop, month),
  };
}
