import type { Cents } from '../money.ts';
import { placeOf, type Place } from './places.ts';

/** One kind of line, as the file names it, and where it goes. */
export interface LineKind {
  readonly transaction: string;
  readonly type: string;
  readonly line: string;
  readonly place: Place | null;
}

export interface Payout {
  readonly id: string;
  readonly channel: Channel;
  readonly start: string;
  readonly end: string;
  readonly deposit: string;
  readonly currency: string;
  /** What the file says was paid. Null when the file doesn't say. */
  readonly stated: Cents | null;
  /** What the lines add up to. */
  readonly sum: Cents;
  readonly lines: number;
  readonly file: string;
}
export type Channel = 'amazon' | 'shopify' | 'walmart' | 'ebay';

/** One line, put together again from the columns. `row` is its place in the file, header included. */
export interface Line {
  readonly index: number;
  readonly payout: Payout;
  readonly kind: LineKind;
  readonly day: string;
  readonly sku: string;
  readonly order: string;
  readonly quantity: number;
  readonly amount: Cents;
  readonly row: number;
}

/** A growing column of numbers. A million lines take 40 MB this way and 600 MB as objects. */
class Column<T extends Float64Array | Int32Array | Uint16Array> {
  data: T;
  size = 0;
  private readonly make: (n: number) => T;
  constructor(make: (n: number) => T) {
    this.make = make;
    this.data = make(1024);
  }
  push(v: number): void {
    if (this.size === this.data.length) {
      const bigger = this.make(this.data.length * 2);
      bigger.set(this.data as never);
      this.data = bigger;
    }
    this.data[this.size++] = v;
  }
}
class Names {
  readonly list: string[] = [];
  private readonly at = new Map<string, number>();
  // The lines of one order follow each other, so the last name is asked for again and again.
  private last = '';
  private lastId = -1;
  id(name: string): number {
    if (name === this.last && this.lastId >= 0) return this.lastId;
    let i = this.at.get(name);
    if (i === undefined) {
      i = this.list.length;
      // A slice of a file keeps the whole file in memory. A copy doesn't.
      const own = name.length > 12 ? (JSON.parse(JSON.stringify(name)) as string) : name;
      this.list.push(own);
      this.at.set(own, i);
    }
    this.last = this.list[i] as string;
    this.lastId = i;
    return i;
  }
  find(name: string): number {
    return this.at.get(name) ?? -1;
  }
}

/** Days since 1 January 1970, from a day written as 2026-09-14. Civil arithmetic, no clock. */
export function dayNumber(day: string): number {
  const m = Number(day.slice(5, 7));
  const y = Number(day.slice(0, 4)) - (m <= 2 ? 1 : 0);
  const d = Number(day.slice(8, 10));
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  return era * 146_097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719_468;
}
export function dayText(n: number): string {
  // Civil date from a day count, without reading a clock or a time zone.
  const z = n + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** All lines of one client, by columns. Adding is the only change it knows. */
export class Ledger {
  readonly payouts: Payout[] = [];
  readonly kinds: LineKind[] = [];
  private readonly kindAt = new Map<string, number>();
  readonly skus = new Names();
  readonly orders = new Names();
  private readonly payout = new Column((n) => new Uint16Array(n));
  private readonly kind = new Column((n) => new Uint16Array(n));
  private readonly sku = new Column((n) => new Int32Array(n));
  private readonly order = new Column((n) => new Int32Array(n));
  private readonly day = new Column((n) => new Int32Array(n));
  private readonly quantity = new Column((n) => new Int32Array(n));
  private readonly amount = new Column((n) => new Float64Array(n));
  private readonly row = new Column((n) => new Int32Array(n));

  /**
   * Rows of exports that are cut by date instead of by payout. The same row can come again in the
   * next export, and a row that was waiting for its payout comes back with one.
   */
  readonly rows = new Map<string, { payout: number; from: number; to: number }[]>();

  get size(): number {
    return this.amount.size;
  }
  /** Lines that were waiting have got their payout. */
  move(from: number, to: number, payout: number): void {
    for (let i = from; i < to; i++) this.payout.data[i] = payout;
  }

  kindId(
    transaction: string,
    type: string,
    line: string,
    place = placeOf(transaction, type, line),
  ): number {
    const key = `${transaction}\u0001${type}\u0001${line}`;
    let i = this.kindAt.get(key);
    if (i === undefined) {
      i = this.kinds.length;
      if (i > 65_000)
        throw new Error('This file has too many different line names to be a payout file');
      this.kinds.push({ transaction, type, line, place });
      this.kindAt.set(key, i);
    }
    return i;
  }

  /** Somebody says what an unknown line is. Every line of that name follows. */
  explain(kind: number, place: Place | null): void {
    const k = this.kinds[kind];
    if (k) this.kinds[kind] = { ...k, place };
  }

  /** `day` is a day count. `payout` is the position the payout will have in `payouts`. */
  add(
    payout: number,
    kind: number,
    day: number,
    sku: string,
    order: string,
    quantity: number,
    amount: Cents,
    row: number,
  ): void {
    if (!Number.isSafeInteger(amount))
      throw new RangeError(`Not a whole number of cents: ${amount}`);
    this.payout.push(payout);
    this.kind.push(kind);
    this.day.push(day);
    this.sku.push(sku === '' ? -1 : this.skus.id(sku));
    this.order.push(order === '' ? -1 : this.orders.id(order));
    this.quantity.push(quantity);
    this.amount.push(amount);
    this.row.push(row);
  }

  at(i: number): Line {
    const payout = this.payouts[this.payout.data[i] ?? 0];
    const kind = this.kinds[this.kind.data[i] ?? 0];
    if (i >= this.size || !payout || !kind) throw new RangeError(`No line ${i}`);
    const s = this.sku.data[i] ?? -1;
    const o = this.order.data[i] ?? -1;
    return {
      index: i,
      payout,
      kind,
      day: dayText(this.day.data[i] ?? 0),
      sku: s < 0 ? '' : (this.skus.list[s] ?? ''),
      order: o < 0 ? '' : (this.orders.list[o] ?? ''),
      quantity: this.quantity.data[i] ?? 0,
      amount: this.amount.data[i] ?? 0,
      row: this.row.data[i] ?? 0,
    };
  }

  /** Goes over the raw columns. Fast enough for a million lines while a finger moves. */
  each(
    f: (
      i: number,
      amount: Cents,
      place: Place | null,
      sku: number,
      day: number,
      quantity: number,
      order: number,
      payout: number,
      kind: number,
    ) => void,
  ): void {
    const n = this.size;
    const place = this.kinds.map((k) => k.place);
    for (let i = 0; i < n; i++) {
      const k = this.kind.data[i] as number;
      f(
        i,
        this.amount.data[i] as number,
        place[k] ?? null,
        this.sku.data[i] as number,
        this.day.data[i] as number,
        this.quantity.data[i] as number,
        this.order.data[i] as number,
        this.payout.data[i] as number,
        k,
      );
    }
  }

  /** The lines behind a figure, newest question first: which lines made this? */
  where(
    test: (l: {
      place: Place | null;
      sku: string;
      day: string;
      kind: LineKind;
      payout: Payout;
    }) => boolean,
    limit = Infinity,
  ): Line[] {
    const out: Line[] = [];
    for (let i = 0; i < this.size && out.length < limit; i++) {
      const l = this.at(i);
      if (test({ place: l.kind.place, sku: l.sku, day: l.day, kind: l.kind, payout: l.payout }))
        out.push(l);
    }
    return out;
  }
}
