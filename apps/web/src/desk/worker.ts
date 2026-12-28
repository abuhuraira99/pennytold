/**
 * One client lives in one worker. Opening another client starts another worker with another memory,
 * so figures of two clients can't meet even by mistake. There is no network code in here.
 */
import {
  cubicFeet,
  fulfilment,
  removal,
  sizeOf,
  usFees,
  type Micros,
  type Parcel,
} from '@pennytold/fees';
import * as e from '@pennytold/engine';

export interface ProductRow {
  readonly sku: string;
  readonly asin: string;
  readonly name: string;
  readonly units: number;
  readonly price: Micros;
  /** For the whole month. */
  readonly left: { readonly best: Micros; readonly low: Micros; readonly high: Micros } | null;
  readonly verdict: e.Verdict;
  readonly odds: number | null;
  readonly reason: e.Reason | null;
  readonly reasonName: string;
  readonly mix: e.Result['mix'];
  readonly missing: number;
  /** A payout of this month isn’t here, so no verdict stands on it. */
  readonly gap: boolean;
}
export interface MonthView {
  readonly month: string;
  readonly rows: readonly ProductRow[];
  readonly total: ReturnType<typeof e.together>;
  readonly finished: {
    readonly share: number;
    readonly refundsToCome: number;
    readonly toCome: Micros;
    readonly bills: readonly string[];
    /** Sales Amazon still holds back. They are in no payout and in no figure here. */
    readonly held: number;
    readonly missing: readonly e.PayoutGap[];
  };
  readonly snapshot: e.Snapshot;
  /** Against the last time somebody looked. */
  readonly moved: e.Moved | null;
  /** Against the month before. */
  readonly versusLast: e.Moved | null;
  readonly sales: Micros;
  /** The products that make this month different from the one before, largest first. */
  readonly movers: readonly { readonly sku: string; readonly name: string; readonly by: Micros }[];
}
export interface Overview {
  /** Names in the advert report that are no product here. */
  readonly strangers: readonly {
    readonly month: string;
    readonly name: string;
    readonly cents: number;
  }[];
  /** The month to show first. */
  readonly first: string;
  /** Every month at a glance. */
  readonly convoy: readonly {
    readonly month: string;
    readonly sales: Micros;
    readonly best: Micros;
    readonly low: Micros;
    readonly high: Micros;
    /** Sales that are still held back. A month with some isn't compared with a whole one. */
    readonly held: number;
    readonly gap: boolean;
  }[];
  readonly today: string;
  readonly months: readonly string[];
  readonly currencies: readonly string[];
  readonly reports: readonly e.FileReport[];
  readonly gaps: readonly e.Trouble[];
  readonly unknown: readonly e.Unknown[];
  readonly payouts: readonly e.Payout[];
  readonly lines: number;
  readonly unaccounted: number;
  readonly noCost: readonly {
    readonly sku: string;
    readonly name: string;
    readonly units: number;
  }[];
  readonly looks: { readonly size: number; readonly returns: number; readonly lost: number };
}
export interface PartView {
  readonly id: string;
  readonly name: string;
  readonly kind: e.Kind;
  /** Per sale, signed: what it takes is negative. */
  readonly each: Micros;
  readonly low?: Micros;
  readonly high?: Micros;
  readonly place?: e.Place;
  readonly lines?: number;
}
export interface ProductView {
  readonly row: ProductRow;
  readonly result: e.Result;
  readonly parts: readonly PartView[];
  /** The same in whole cents that add up to what is left, for showing. */
  readonly shown: { readonly price: number; readonly parts: readonly number[] };
  readonly batches: readonly { readonly batch: e.Batch; readonly units: number }[];
  readonly rate: number;
  /** The share of returned units that is counted as sold again, and whether a report says so. */
  readonly resold: { readonly share: number; readonly known: boolean };
  readonly hasSize: boolean;
  readonly size: Parcel | null;
  readonly history: readonly {
    readonly month: string;
    readonly best: Micros | null;
    readonly low: Micros | null;
    readonly high: Micros | null;
    readonly units: number;
  }[];
  readonly dropping: e.Dropping | null;
}
export interface Stored {
  readonly settings: e.Settings;
  readonly decisions: readonly e.Decision[];
  readonly terms: readonly e.Terms[];
  readonly snapshots: Readonly<Record<string, e.Snapshot>>;
  /** What was paid out of the bank in a month, in cents. Nobody's file says it. */
  readonly paid: Readonly<Record<string, e.Bought>>;
  /** Fees that were sent to the client, by month. */
  readonly billed: Readonly<Record<string, e.Billed>>;
}
export interface Summary {
  readonly month: string;
  readonly today: string;
  readonly left: { readonly best: Micros; readonly low: Micros; readonly high: Micros };
  readonly sales: Micros;
  readonly products: number;
  readonly loses: number;
  readonly depends: number;
  readonly noCost: number;
  readonly unknown: number;
  readonly looks: number;
  readonly gaps: number;
  readonly finished: number;
  readonly held: number;
  readonly versusLast: number | null;
  /** A payout of the shown month is missing. */
  readonly gap: boolean;
  readonly billsUnknown: boolean;
  /** What the month took, by how it is known. */
  readonly mix: e.Result['mix'];
}

const PLACE_NAMES: Partial<Record<e.Place, string>> = {
  extras: 'Shipping and gift wrap',
  discount: 'Discounts you gave',
  refund: 'Refunds',
  commission: 'Amazon’s commission',
  kept: 'Commission kept on refunds',
  delivery: 'Packing and delivery',
  returnsFee: 'Handling of returns',
  shelf: 'Storage',
  lowStock: 'Fee for running low',
  inbound: 'Sending stock in',
  adverts: 'Adverts',
  deals: 'Deals and coupons',
  removal: 'Taking stock back',
  madeGood: 'Paid back by Amazon',
  plan: 'Monthly plan',
  exchange: 'Exchange',
};

class Desk {
  private book = new e.ClientBook(usFees);
  private stored: Stored = {
    settings: e.NO_SETTINGS,
    decisions: [],
    terms: [],
    snapshots: {},
    paid: {},
    billed: {},
  };
  private readonly memo = new Map<string, e.Result[]>();

  private forget(): void {
    this.memo.clear();
  }
  private results(month: string): e.Result[] {
    let list = this.memo.get(month);
    if (!list) this.memo.set(month, (list = this.book.results(month)));
    return list;
  }
  private name(sku: string): string {
    if (sku === e.THE_SHOP) return 'The shop itself';
    return this.book.shop().items.get(sku)?.name ?? sku;
  }

  /** Starts a client from what was kept. */
  async open(
    files: readonly { name: string; bytes: ArrayBuffer }[],
    stored: Stored,
  ): Promise<Overview> {
    this.book = new e.ClientBook(usFees, stored.settings);
    this.stored = stored;
    this.forget();
    for (const f of files) await this.book.add(f.name, new Uint8Array(f.bytes));
    return this.overview();
  }
  async add(files: readonly { name: string; bytes: ArrayBuffer }[]): Promise<{
    overview: Overview;
    reports: readonly e.FileReport[];
    /** Payouts that share no product with what was here before. Somebody else's, perhaps. */
    foreign: readonly string[];
  }> {
    const reports: e.FileReport[] = [];
    const { ledger } = this.book;
    const known = ledger.skus.list.length;
    const before = ledger.payouts.length;
    for (const f of files) reports.push(await this.book.add(f.name, new Uint8Array(f.bytes)));
    const shares = new Set<number>();
    const sells = new Set<number>();
    ledger.each((_, __, ___, sku, ____, _____, ______, payout) => {
      if (payout < before || sku < 0) return;
      sells.add(payout);
      if (sku < known) shares.add(payout);
    });
    const foreign =
      known === 0
        ? []
        : [
            ...new Set(
              [...sells].filter((p) => !shares.has(p)).map((p) => ledger.payouts[p]?.file ?? ''),
            ),
          ];
    this.forget();
    return { overview: this.overview(), reports, foreign };
  }
  set(stored: Stored): Overview {
    const same = JSON.stringify(stored.settings) === JSON.stringify(this.stored.settings);
    this.stored = stored;
    // A decision or a payment changes no result, so nothing has to be counted again for it.
    if (!same) {
      this.book.settings = stored.settings;
      this.forget();
    }
    return this.overview();
  }
  overview(): Overview {
    const b = this.book;
    if (b.ledger.size === 0)
      return {
        today: '',
        strangers: [],
        first: '',
        convoy: [],
        months: [],
        currencies: [],
        reports: b.reports,
        gaps: [],
        unknown: [],
        payouts: [],
        lines: 0,
        unaccounted: 0,
        noCost: [],
        looks: { size: 0, returns: 0, lost: 0 },
      };
    const { shop } = b.shop();
    const months = b.months();
    const missing = new Map<string, number>();
    for (const m of months)
      for (const r of this.results(m))
        if (r.left === null) missing.set(r.sku, (missing.get(r.sku) ?? 0) + r.units);
    const looks = b.looks();
    const convoy = months.map((m) => {
      const list = this.results(m);
      const { best, low, high } = e.together(list);
      return {
        month: m,
        best,
        low,
        high,
        sales: e.salesOf(list),
        held: Math.round(e.seenSales(shop, m).held),
        gap: this.gap(m),
      };
    });
    return {
      today: shop.today,
      first: e.shownFirst(convoy, shop.today),
      convoy,
      months,
      currencies: b.currencies,
      reports: b.reports,
      gaps: b.gaps(),
      strangers: [...b.strangers],
      unknown: shop.months.unknown,
      payouts: b.ledger.payouts,
      lines: b.ledger.size,
      unaccounted: e.unaccounted(b.ledger, shop.months),
      noCost: [...missing]
        .map(([sku, units]) => ({ sku, units, name: this.name(sku) }))
        .sort((x, y) => y.units - x.units),
      looks: { size: looks.size.length, returns: looks.returns.length, lost: looks.lost.length },
    };
  }
  private gap(month: string): boolean {
    return e.missingIn(this.book.shop().shop, month).length > 0;
  }
  private row(r: e.Result): ProductRow {
    // Bills of a whole month on the sales of a part of it: that is no ground for a verdict.
    const gap = this.gap(r.month);
    const reason = !gap && r.verdict === 'depends' ? (r.reasons[0] ?? null) : null;
    return {
      sku: r.sku,
      asin: this.book.shop().items.get(r.sku)?.asin ?? '',
      name: this.name(r.sku),
      units: r.units,
      price: Math.round((r.printed.price ?? 0) / Math.max(1, r.units)),
      left: r.left,
      verdict: gap && r.left ? 'depends' : r.verdict,
      odds: gap ? null : e.odds(r),
      gap,
      reason,
      reasonName: reason?.id.startsWith('bill:')
        ? (r.shares.find((s) => `bill:${s.bill.id}` === reason.id)?.bill.name ?? '')
        : '',
      mix: r.mix,
      missing: r.cost.missing,
    };
  }
  private movers(now: readonly e.Result[], then: readonly e.Result[]): MonthView['movers'] {
    const by = new Map<string, Micros>();
    for (const r of now) if (r.left) by.set(r.sku, r.left.best);
    for (const r of then) if (r.left) by.set(r.sku, (by.get(r.sku) ?? 0) - r.left.best);
    return [...by]
      .map(([sku, m]) => ({ sku, by: m, name: this.name(sku) }))
      .sort((a, b) => Math.abs(b.by) - Math.abs(a.by))
      .slice(0, 6);
  }
  month(month: string): MonthView {
    const list = this.results(month);
    const { shop } = this.book.shop();
    const f = e.finished(shop, month, list);
    const snap = e.snapshot(list, month, shop.today);
    const seen = this.stored.snapshots[month];
    const before = e.monthBefore(month);
    const last =
      this.book.months().includes(before) && !this.gap(month) && !this.gap(before)
        ? e.snapshot(this.results(before), before, shop.today)
        : null;
    return {
      month,
      // A product without a sale can still have cost something, and it is in the sum above the list.
      rows: list
        .filter((r) => r.units > 0 || Math.abs(r.left?.best ?? 0) >= 5_000)
        .map((r) => this.row(r)),
      total: e.together(list),
      snapshot: snap,
      finished: {
        share: f.share,
        refundsToCome: f.refundsToCome,
        toCome: f.toCome,
        bills: f.billsToCome.map((b) => b.name),
        held: Math.round(f.held),
        missing: f.missing,
      },
      moved: seen && seen.profit !== snap.profit ? e.whatMoved(seen, snap) : null,
      versusLast: last ? e.whatMoved(last, snap) : null,
      sales: e.salesOf(list),
      movers: last ? this.movers(list, this.results(before)) : [],
    };
  }
  product(sku: string, month: string): ProductView | null {
    const r = this.results(month).find((x) => x.sku === sku);
    if (!r) return null;
    const { shop, items } = this.book.shop();
    const n = Math.max(1, r.units);
    const each = (m: Micros) => Math.round(m / n);
    const parts: PartView[] = [];
    if (r.goods !== null)
      parts.push({
        id: 'goods',
        name: 'Your goods',
        kind: r.cost.guessed > 0 ? 'assumed' : 'measured',
        each: -each(r.goods),
      });
    for (const [place, m] of Object.entries(r.printed) as [e.Place, Micros][]) {
      if (place === 'price' || m === 0) continue;
      parts.push({
        id: `place:${place}`,
        name: PLACE_NAMES[place] ?? place,
        kind: 'measured',
        each: each(m),
        place,
        lines: e.linesBehind(this.book.ledger, shop.months, sku, month, place).length,
      });
    }
    for (const s of r.shares) {
      if (s.best === 0 && Object.values(s.by).every((x) => x === 0)) continue;
      const ways = Object.values(s.by);
      parts.push({
        id: `bill:${s.bill.id}`,
        name: s.bill.name,
        kind: s.kind,
        each: -each(s.best),
        ...(ways.length > 1
          ? { low: -each(Math.max(...ways)), high: -each(Math.min(...ways)) }
          : {}),
      });
    }
    if (r.goodsBack !== 0)
      parts.push({
        id: 'goodsBack',
        name: 'Returned goods sold again',
        kind: 'assumed',
        each: each(r.goodsBack),
      });
    if (r.toCome !== 0)
      parts.push({
        id: 'toCome',
        name: 'Returns still to come',
        kind: 'assumed',
        each: -each(r.toCome),
      });
    const item = items.get(sku);
    const history = this.book.months().map((m) => {
      const x = this.results(m).find((y) => y.sku === sku);
      return {
        month: m,
        units: x?.units ?? 0,
        best: x?.left?.best ?? null,
        low: x?.left?.low ?? null,
        high: x?.left?.high ?? null,
      };
    });
    return {
      row: this.row(r),
      result: r,
      parts,
      shown: (() => {
        // Largest remainder over the parts, so that the shown lines add up to the shown result.
        const total = Math.round(each(r.printed.price ?? 0) / 10_000);
        const left = r.left ? Math.round(r.left.best / n / 10_000) : null;
        const exact = parts.map((p) => p.each / 10_000);
        const cents = exact.map((x) => Math.floor(x));
        const goal = left === null ? Math.round(exact.reduce((a, x) => a + x, 0)) : left - total;
        let off = goal - cents.reduce((a, x) => a + x, 0);
        const order = exact
          .map((x, i) => [x - Math.floor(x), i] as const)
          .sort((a, b) => b[0] - a[0]);
        for (const [, i] of order) {
          if (off <= 0) break;
          cents[i] = (cents[i] ?? 0) + 1;
          off--;
        }
        return { price: total, parts: cents };
      })(),
      batches: r.cost.uses,
      rate: r.returns.rate,
      resold: {
        share: shop.products.get(sku)?.resold ?? e.RESOLD.best,
        known: shop.products.get(sku)?.resold !== undefined,
      },
      hasSize: item?.parcel != null,
      size: item?.parcel ?? null,
      history,
      dropping: this.gap(month)
        ? null
        : e.dropping(
            r,
            item?.parcel
              ? {
                  units: 0,
                  unitCost: 0,
                  quickSale: 0,
                  removal: removal(usFees, sizeOf(usFees, item.parcel, shop.today), shop.today),
                }
              : undefined,
          ),
    };
  }
  /** Down to the lines of the file. */
  lines(
    sku: string,
    month: string,
    place: e.Place,
  ): {
    lines: readonly {
      day: string;
      order: string;
      kind: string;
      amount: number;
      row: number;
      file: string;
      payout: string;
    }[];
    sum: number;
  } {
    const { shop } = this.book.shop();
    const all = e.linesBehind(this.book.ledger, shop.months, sku, month, place);
    return {
      sum: all.reduce((a, l) => a + l.amount, 0),
      lines: all.slice(0, 400).map((l) => ({
        day: l.day,
        order: l.order,
        kind: `${l.kind.transaction}, ${l.kind.line || l.kind.type}`,
        amount: l.amount,
        row: l.row,
        file: l.payout.file,
        payout: l.payout.id,
      })),
    };
  }
  /** And back: where did this kind of line go? */
  payout(id: string): {
    kinds: readonly {
      transaction: string;
      type: string;
      line: string;
      place: e.Place | null;
      cents: number;
      lines: number;
    }[];
  } {
    const { ledger } = this.book;
    const at = ledger.payouts.findIndex((p) => p.id === id);
    const by = new Map<number, { cents: number; lines: number }>();
    ledger.each((_, cents, __, ___, ____, _____, ______, payout, kind) => {
      if (payout !== at) return;
      const x = by.get(kind) ?? { cents: 0, lines: 0 };
      x.cents += cents;
      x.lines++;
      by.set(kind, x);
    });
    return {
      kinds: [...by]
        .flatMap(([k, x]) => {
          const kind = ledger.kinds[k];
          return kind ? [{ ...kind, ...x }] : [];
        })
        .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents)),
    };
  }
  reprice(
    sku: string,
    month: string,
    price: Micros,
  ): { repriced: e.Repriced; fee: Micros; share: number } | null {
    const r = this.results(month).find((x) => x.sku === sku);
    const item = this.book.shop().items.get(sku);
    const now = r ? Math.round((r.printed.price ?? 0) / Math.max(1, r.units) / 10_000) * 10_000 : 0;
    if (!r || !item?.parcel || now <= 0) return null;
    const it: e.PriceItem = {
      parcel: item.parcel,
      category: item.category,
      type: item.type,
      price: now,
    };
    const repriced = e.repricing(usFees, r, it, price, this.book.today);
    return repriced
      ? {
          repriced,
          fee: fulfilment(usFees, it, price, this.book.today).total,
          share: ((r.left?.best ?? 0) / r.units + repriced.perSale) / price,
        }
      : null;
  }
  /** The lowest price from which nothing is lost, at the fees of today. Null when there is none in reach. */
  breakEven(sku: string, month: string): Micros | null {
    const r = this.results(month).find((x) => x.sku === sku);
    const item = this.book.shop().items.get(sku);
    if (!r?.left || !item?.parcel || r.units === 0) return null;
    const now = Math.round((r.printed.price ?? 0) / r.units / 10_000) * 10_000;
    if (now <= 0) return null;
    const it = { parcel: item.parcel, category: item.category, type: item.type, price: now };
    const each = r.left.best / r.units;
    const left = (p: Micros) =>
      each + (e.repricing(usFees, r, it, p, this.book.today)?.perSale ?? -Infinity);
    // Between two prices at which a fee jumps, more price always leaves more. So each stretch is
    // looked at from its lower end, and only the one in which it turns is halved.
    const stops = [
      100,
      ...e.priceSteps(usFees, item.category, this.book.today).map((s) => s / 10_000),
    ];
    let high = Math.round((now * 3) / 10_000);
    if (left(high * 10_000) < 0) return null;
    for (const s of [...new Set(stops)].sort((a, b) => b - a)) {
      if (s >= high) continue;
      const low = s === 100 ? s : s + 1;
      if (left(low * 10_000) >= 0) {
        if (s !== 100 && left(s * 10_000) < 0) return low * 10_000;
        high = s;
        continue;
      }
      let a = low;
      while (high - a > 1) {
        const mid = Math.floor((a + high) / 2);
        if (left(mid * 10_000) >= 0) high = mid;
        else a = mid;
      }
      return high * 10_000;
    }
    return high * 10_000;
  }
  ads(sku: string, month: string, cut: number): e.LessAds | null {
    const r = this.results(month).find((x) => x.sku === sku);
    return r ? e.cuttingAds(r, cut) : null;
  }
  box(
    sku: string,
    month: string,
    parcel: Parcel,
  ): { perSale: Micros; perMonth: Micros; feet: number } | null {
    const r = this.results(month).find((x) => x.sku === sku);
    const item = this.book.shop().items.get(sku);
    if (!r || !item?.parcel || r.units === 0) return null;
    const it: e.PriceItem = {
      parcel: item.parcel,
      category: item.category,
      type: item.type,
      price: item.price ?? Math.round((r.printed.price ?? 0) / r.units),
    };
    return { ...e.reboxing(usFees, r, it, parcel, this.book.today), feet: cubicFeet(parcel) };
  }
  cash(month: string, paid: e.Bought): { where: e.Where; arrivals: e.Arrival[] } {
    const { ledger, settings } = this.book;
    const where = e.whereIsIt(ledger, this.results(month), month, settings.home, paid);
    const last = ledger.payouts
      .filter((p) => p.currency === settings.home)
      .map((p) => p.end)
      .sort()
      .at(-1);
    // Sales no payout shows yet, at what a sale brings after commission and delivery.
    // Always the same month, so that the answer doesn't depend on the one that is open.
    const convoy = this.overview();
    const list = this.results(convoy.first);
    const each =
      list.reduce(
        (a, r) =>
          a +
          (['price', 'extras', 'discount', 'commission', 'delivery'] as const).reduce(
            (b, k) => b + (r.printed[k] ?? 0),
            0,
          ),
        0,
      ) /
      Math.max(
        1,
        list.reduce((a, r) => a + r.units, 0),
      );
    const held = e.heldSales(this.book.shop().shop);
    return {
      where,
      arrivals: last
        ? e.arrivals(
            held.map((h) => ({ day: h.day, cents: Math.round((h.units * each) / 10_000) })),
            last,
          )
        : [],
    };
  }
  looks(): ReturnType<e.ClientBook['looks']> {
    return this.book.looks();
  }
  private feeOf(month: string): e.FeeCalculation | null {
    const t = e.termsFor(this.stored.terms, month, this.stored.billed);
    if (!t) return null;
    // A loss is carried from month to month under the terms of each month.
    let carried = 0;
    for (const m of this.book.months()) {
      if (m >= month) break;
      const x = e.termsFor(this.stored.terms, m, this.stored.billed);
      if (x) carried = e.agreedFee(x, m, this.results(m), carried).carriesOn;
    }
    return e.agreedFee(t, month, this.results(month), carried, this.gap(month));
  }
  fee(month: string): e.FeeCalculation | null {
    const f = this.feeOf(month);
    return (
      f && {
        ...f,
        corrections: e.corrections(this.stored.billed, month, (m) => {
          const x = this.feeOf(m);
          return x && x.waitsFor.length === 0 && !x.payoutMissing ? x.fee : null;
        }),
      }
    );
  }
  billNames(): readonly { id: string; name: string }[] {
    const { shop } = this.book.shop();
    const all = new Map<string, string>();
    for (const m of this.book.months())
      for (const b of e.allBills(shop, m, e.dayNumber(shop.today)))
        // Named adverts and those for the whole shop are one bill in an agreement.
        if (b.id === 'adverts' || b.id === 'advertsRest') all.set('adverts', 'Adverts');
        else all.set(b.id, b.name);
    return [...all].map(([id, name]) => ({ id, name }));
  }
  letter(month: string, question: Record<string, string>, plans: readonly e.Paragraph[]): e.Letter {
    const { shop } = this.book.shop();
    const list = this.results(month);
    const before = e.monthBefore(month);
    return e.letter({
      month,
      results: list,
      names: new Map([
        ...[...this.book.shop().items].map(([sku, i]) => [sku, i.name] as const),
        [e.THE_SHOP, 'Bills of a month without sales'] as const,
      ]),
      now: e.snapshot(list, month, shop.today),
      last: this.book.months().includes(before)
        ? e.snapshot(this.results(before), before, shop.today)
        : null,
      finished: e.finished(shop, month, list),
      fee: this.fee(month),
      question: (r) => question[r.sku] ?? null,
      plans,
      lastMissing: this.gap(before),
      billsUnknown: this.book.billsUnknown,
    });
  }
  entries(): readonly (e.Entry & { readonly balanced: boolean })[] {
    return this.book.ledger.payouts
      .flatMap((p) => e.entriesFor(this.book.ledger, p))
      .map((x) => ({ ...x, balanced: e.balanced(x) }));
  }
  /** Journals are for one currency. Two in one file would be added up by the bookkeeping. */
  file(
    kind: 'quickbooks' | 'xero' | 'adLimits' | 'suppliers',
    month: string,
    currency: string,
  ): string {
    const entries = () =>
      this.book.ledger.payouts
        .filter((p) => p.currency === currency)
        .flatMap((p) => e.entriesFor(this.book.ledger, p));
    if (kind === 'quickbooks') return e.quickBooksFile(entries());
    if (kind === 'xero') return e.xeroFile(entries());
    if (kind === 'adLimits') return e.adLimitFile(this.results(month));
    return e.supplierFile(this.results(month), (sku) =>
      Object.hasOwn(this.stored.settings.suppliers, sku)
        ? (this.stored.settings.suppliers[sku] ?? null)
        : null,
    );
  }
  lookBacks(): readonly { decision: e.Decision; looks: e.LookBack[] }[] {
    const add = (day: string, n: number) => e.dayText(e.dayNumber(day) + n);
    const months = this.book.months();
    const today = this.book.today;
    return this.stored.decisions.map((d) => ({
      decision: d,
      looks: e.lookBack(
        d,
        (after) => {
          // The first whole month that ended after so many days, and only when it is nearly finished.
          const m = e.monthBefore(e.monthOf(add(d.day, after)));
          if (
            !months.includes(m) ||
            m <= e.monthOf(d.day).slice(0, 7) ||
            e.dayNumber(today) < e.dayNumber(`${e.monthAfter(m)}-01`) + 14
          )
            return null;
          return (
            this.results(m).find((r) => r.sku === d.sku)?.left?.best ??
            (d.what === 'drop' ? 0 : null)
          );
        },
        add,
      ),
    }));
  }
  /** What the morning view shows of a client, without opening it again. */
  summary(): Summary | null {
    const months = this.book.months();
    if (this.book.ledger.size === 0 || months.length === 0) return null;
    const today = this.book.today;
    const over = this.overview();
    const month = e.shownFirst(over.convoy, today);
    const v = this.month(month);
    const o = over;
    const count = (x: e.Verdict) => v.rows.filter((r) => r.verdict === x).length;
    return {
      month,
      today,
      left: { best: v.total.best, low: v.total.low, high: v.total.high },
      sales: v.sales,
      products: v.rows.length,
      loses: count('loses'),
      depends: count('depends'),
      noCost: o.noCost.length,
      unknown: o.unknown.length,
      looks: o.looks.size + o.looks.returns + o.looks.lost,
      finished: v.finished.share,
      held: v.finished.held,
      gaps: o.gaps.length,
      versusLast: v.versusLast?.by ?? null,
      gap: v.finished.missing.length > 0,
      billsUnknown: this.book.billsUnknown,
      mix: v.rows
        .filter((r) => r.left !== null)
        .reduce(
          (a, x) => ({
            measured: a.measured + x.mix.measured,
            shared: a.shared + x.mix.shared,
            assumed: a.assumed + x.mix.assumed,
          }),
          { measured: 0, shared: 0, assumed: 0 },
        ),
    };
  }
  /** An invented client with half a year of files, for looking around. */
  async sample(
    id: string,
  ): Promise<{ files: { name: string; bytes: ArrayBuffer }[]; settings: e.Settings }> {
    const w = await import('@pennytold/worlds');
    const b = w.SHOPS.find((x) => x.business.id === id)?.business ?? {
      ...w.makeBusiness('shelf-18', 262, 48),
      shop: 'North Shelf',
      owner: 'Sunniva',
    };
    const h = w.odd(id, w.live(b));
    const text = new TextEncoder();
    const months = [...h.truth.keys()].filter((m) => m < '2026-12');
    const bills: e.OwnBill[] = [
      ...months.map((m): e.OwnBill => ({
        id: 'freight',
        name: 'Sea freight',
        cents: w.freightOf(h, m),
        from: m,
        to: m,
        keys: ['bulk', 'units'],
        stays: false,
        trust: 'known',
      })),
      ...b.bills
        .filter((x) => x.cause !== 'brand')
        .map((x): e.OwnBill => ({
          id: x.cause === 'space' ? 'rent' : 'help',
          name: x.name,
          cents: x.cents,
          from: months[0] ?? b.start.slice(0, 7),
          to: null,
          keys: x.cause === 'space' ? ['space', 'bulk', 'equal'] : ['units', 'sales'],
          stays: x.stays,
          trust: 'known',
        })),
    ];
    return {
      files: w
        .oddFiles(id, w.sampleFiles(h, w.daysBetween(b.start, '2026-12-10')))
        .map((f) => ({ name: f.name, bytes: text.encode(f.text).buffer })),
      settings: { ...e.NO_SETTINGS, bills },
    };
  }
}
const desk = new Desk();
export type DeskApi = {
  [K in keyof Desk as Desk[K] extends (...a: never[]) => unknown ? K : never]: Desk[K];
};

onmessage = async ({
  data,
}: MessageEvent<{ id: number; method: keyof DeskApi; args: unknown[] }>) => {
  try {
    const f = desk[data.method] as (...a: unknown[]) => unknown;
    postMessage({ id: data.id, ok: await f.apply(desk, data.args) });
  } catch (error) {
    postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : 'Something went wrong',
    });
  }
};
