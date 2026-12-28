import type { Cents } from '../money.ts';
import { delimiterOf, key } from '../files/text.ts';
import { dayNumber, dayText, type Ledger, type Payout } from './ledger.ts';

/** Reads Amazon's settlement report, flat file V2, in pieces of any size. */

const NEEDED = [
  'settlement-id',
  'transaction-type',
  'amount-type',
  'amount-description',
  'amount',
] as const;
const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  'settlement-id': ['settlementid'],
  'transaction-type': ['transactiontype'],
  'amount-type': ['amounttype'],
  'amount-description': ['amountdescription', 'amount-desc'],
  amount: ['total'],
};

export type Trouble =
  | {
      readonly what: 'missingColumns';
      readonly columns: readonly string[];
      readonly found: readonly string[];
    }
  | { readonly what: 'badAmount'; readonly row: number; readonly text: string }
  | { readonly what: 'mixedDecimals'; readonly row: number; readonly text: string }
  | { readonly what: 'badDate'; readonly row: number; readonly text: string }
  | { readonly what: 'shortLine'; readonly row: number }
  | { readonly what: 'noTotal'; readonly payout: string }
  | { readonly what: 'alreadyRead'; readonly payout: string }
  | {
      readonly what: 'readDifferently';
      readonly payout: string;
      readonly before: Cents;
      readonly now: Cents;
    }
  | {
      readonly what: 'doubled';
      readonly payout: string;
      readonly lines: number;
      readonly amount: Cents;
      readonly settles: boolean;
    }
  | {
      readonly what: 'doesNotMatch';
      readonly payout: string;
      readonly by: Cents;
      readonly currency: string;
    }
  | { readonly what: 'gap'; readonly from: string; readonly to: string }
  | { readonly what: 'overlap'; readonly from: string; readonly to: string }
  | { readonly what: 'empty' }
  /** The file couldn't be read at all. Nothing of it is counted. */
  | { readonly what: 'unreadable'; readonly text: string }
  /** A newer file gave another figure for the same thing, and the newer one counts. */
  | { readonly what: 'replaced'; readonly count: number; readonly example: string };

const DIGITS: Readonly<Record<string, number>> = { JPY: 0, KRW: 0, CLP: 0, VND: 0 };
export const minorDigits = (currency: string): number => DIGITS[currency] ?? 2;

type Decimals = 'point' | 'comma' | null;

/**
 * An amount to whole minor units, digit by digit and never through a fraction. Null when it isn't
 * an amount. `seen` learns which sign the file uses for decimals.
 */
export function toMinor(
  text: string,
  digits: number,
  decimals: Decimals,
): { amount: Cents; decimals: Decimals } | null {
  // Nearly every amount looks like -12.34. Read those digit by digit.
  if (digits === 2 && decimals !== 'comma') {
    const n = text.length;
    let i = text.charCodeAt(0) === 45 ? 1 : 0;
    const minus = i === 1;
    if (n - i >= 4 && n - i <= 13 && text.charCodeAt(n - 3) === 46) {
      let value = 0;
      for (; i < n; i++) {
        if (i === n - 3) continue;
        const c = text.charCodeAt(i) - 48;
        if (c < 0 || c > 9) break;
        value = value * 10 + c;
      }
      if (i === n) return { amount: value === 0 ? 0 : minus ? -value : value, decimals: 'point' };
    }
  }
  let s = text.trim();
  let sign = 1;
  if (s.startsWith('-') || s.startsWith('\u2212')) {
    sign = -1;
    s = s.slice(1);
  } else if (s.startsWith('(') && s.endsWith(')')) {
    sign = -1;
    s = s.slice(1, -1);
  } else if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(/[\s\u00a0\u202f]/g, '');
  let whole = s;
  let part = '';
  let seen: Decimals = null;
  const point = s.lastIndexOf('.');
  const comma = s.lastIndexOf(',');
  const at = Math.max(point, comma);
  if (at >= 0) {
    const mark: Decimals = at === point ? 'point' : 'comma';
    const tail = s.length - at - 1;
    const other = mark === 'point' ? comma : point;
    const alone = s.indexOf(s[at] ?? '') === at;
    // "1,234" could be both. Three digits after a lone sign are thousands, unless the file said otherwise.
    const thousands = tail === 3 && other < 0 && decimals !== mark && !/^0/.test(s);
    if (thousands || !alone) {
      if (!alone && other >= 0) return null;
      whole = s;
      seen = thousands && alone ? null : mark === 'point' ? 'comma' : 'point';
    } else {
      whole = s.slice(0, at);
      part = s.slice(at + 1);
      seen = mark;
    }
  }
  if (
    !/^\d{1,3}(?:[.,]\d{3})+$|^\d*$/.test(whole) ||
    !/^\d*$/.test(part) ||
    (whole === '' && part === '')
  )
    return null;
  // More digits than the currency has are only fine when they are zeros.
  if (part.length > digits && /[1-9]/.test(part.slice(digits))) return null;
  const value = Number(whole.replace(/[.,]/g, '') + part.slice(0, digits).padEnd(digits, '0'));
  return Number.isSafeInteger(value)
    ? { amount: value === 0 ? 0 : sign * value, decimals: seen }
    : null;
}

/** 2026-09-14, 14.09.2026 and 09/14/2026 to a day count. Amazon's US files use the first form. */
export function toDay(text: string): number | null {
  const s = text.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (m) return valid(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  return m ? valid(Number(m[3]), Number(m[1]), Number(m[2])) : null;
}
function valid(y: number, m: number, d: number): number | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  return dayNumber(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}

/** Where each column stands. Looked up once per file instead of a million times. */
interface Places {
  readonly id: number;
  readonly total: number;
  readonly currency: number;
  readonly start: number;
  readonly end: number;
  readonly deposit: number;
  readonly amount: number;
  readonly transaction: number;
  readonly type: number;
  readonly line: number;
  readonly day: number;
  readonly time: number;
  readonly sku: number;
  readonly order: number;
  readonly quantity: number;
}

interface Open {
  position: number;
  id: string;
  start: string;
  end: string;
  deposit: string;
  currency: string;
  stated: Cents | null;
  sum: Cents;
  lines: number;
  skip: boolean;
}

export class SettlementReader {
  readonly troubles: Trouble[] = [];
  private readonly ledger: Ledger;
  private readonly file: string;
  private rest = '';
  private delimiter = '\t';
  private col: Record<string, number> | null = null;
  private at: Places | null = null;
  private width = 0;
  private row = 0;
  private decimals: Decimals = null;
  private readonly open = new Map<string, Open>();
  private last: Open | null = null;
  private stopped = false;
  private readonly kinds = new Map<string, { t: string; a: string; id: number }[]>();
  private lastDay: string | null = null;
  private lastDayNumber = 0;

  constructor(ledger: Ledger, file: string) {
    this.ledger = ledger;
    this.file = file;
  }

  static looksRight(head: string): boolean {
    const first = head.split(/\r?\n/, 1)[0] ?? '';
    const keys = first.split(delimiterOf(first)).map((h) => key(h.replace(/^"|"$/g, '')));
    return (
      keys.includes('settlement-id') &&
      (keys.includes('amount-type') ||
        keys.includes('amount-description') ||
        keys.includes('transaction-type'))
    );
  }

  push(chunk: string): void {
    if (this.stopped) return;
    const text = this.rest + chunk;
    let at = 0;
    for (;;) {
      const end = text.indexOf('\n', at);
      if (end < 0) break;
      this.line(text.charCodeAt(end - 1) === 13 ? text.slice(at, end - 1) : text.slice(at, end));
      at = end + 1;
      if (this.stopped) return;
    }
    this.rest = text.slice(at);
  }

  private line(text: string): void {
    this.row++;
    if (text === '') return;
    if (!this.col) {
      this.header(text);
      return;
    }
    const c = this.at as Places;
    let cells = text.split(this.delimiter);
    if (this.delimiter !== '\t' && text.includes('"')) cells = unquote(text, this.delimiter);
    if (cells.length < this.width - 6) {
      this.troubles.push({ what: 'shortLine', row: this.row });
      return;
    }
    const get = (i: number): string => (i < 0 ? '' : (cells[i] ?? ''));
    const id = get(c.id);
    let p = this.last && this.last.id === id ? this.last : this.open.get(id);
    if (!p) p = this.begin(id);
    this.last = p;
    const stated = get(c.total);
    const digits = minorDigits(p.currency || get(c.currency) || 'USD');
    if (stated !== '') {
      // The first row of a payout carries its dates and its total, and no money of its own.
      p.currency = get(c.currency) || p.currency;
      p.start = get(c.start);
      p.end = get(c.end);
      p.deposit = get(c.deposit);
      const total = toMinor(stated, minorDigits(p.currency || 'USD'), this.decimals);
      if (!total) this.troubles.push({ what: 'badAmount', row: this.row, text: stated });
      else {
        this.learn(total.decimals, stated);
        p.stated = total.amount;
      }
    }
    const raw = get(c.amount);
    if (raw === '') {
      if (stated === '' && get(c.transaction) !== '')
        this.troubles.push({ what: 'badAmount', row: this.row, text: '' });
      return;
    }
    const value = toMinor(raw, digits, this.decimals);
    if (!value) {
      this.troubles.push({ what: 'badAmount', row: this.row, text: raw });
      return;
    }
    this.learn(value.decimals, raw);
    const [t, a, d] = [get(c.transaction), get(c.type), get(c.line)];
    // Few different kinds, so they are kept by description first.
    let list = this.kinds.get(d);
    if (!list) this.kinds.set(d, (list = []));
    let kind = list.find((k) => k.t === t && k.a === a)?.id;
    if (kind === undefined) {
      kind = this.ledger.kindId(t, a, d);
      list.push({ t, a, id: kind });
    }
    const when = get(c.day) || get(c.time);
    if (when !== this.lastDay || when === '') {
      const n = toDay(when);
      if (n === null && when !== '')
        this.troubles.push({ what: 'badDate', row: this.row, text: when });
      this.lastDay = when;
      this.lastDayNumber = n ?? toDay(p.end) ?? 0;
    }
    p.sum += value.amount;
    p.lines++;
    if (p.skip) return;
    this.ledger.add(
      p.position,
      kind,
      this.lastDayNumber,
      get(c.sku),
      get(c.order),
      Number(get(c.quantity)) || 0,
      value.amount,
      this.row,
    );
  }

  private learn(found: Decimals, text: string): void {
    if (!found) return;
    if (this.decimals && this.decimals !== found)
      this.troubles.push({ what: 'mixedDecimals', row: this.row, text });
    this.decimals ??= found;
  }

  private header(text: string): void {
    const clean = text.replace(/^\ufeff/, '');
    this.delimiter = delimiterOf(clean);
    const names = clean.split(this.delimiter).map((h) => key(h.replace(/^"|"$/g, '')));
    const col: Record<string, number> = {};
    names.forEach((n, i) => (col[n] ??= i));
    for (const [name, others] of Object.entries(OTHER_NAMES))
      if (col[name] === undefined)
        for (const o of others) if (col[o] !== undefined) col[name] ??= col[o];
    const missing = [...NEEDED, 'total-amount', 'currency'].filter((n) => col[n] === undefined);
    // Either of the two date columns will do. Without both, no line would know its month.
    if (col['posted-date'] === undefined && col['posted-date-time'] === undefined)
      missing.push('posted-date');
    if (missing.length > 0) {
      this.troubles.push({
        what: 'missingColumns',
        columns: missing,
        found: names.filter(Boolean),
      });
      this.stopped = true;
      return;
    }
    this.col = col;
    const at = (name: string): number => col[name] ?? -1;
    this.at = {
      id: at('settlement-id'),
      total: at('total-amount'),
      currency: at('currency'),
      start: at('settlement-start-date'),
      end: at('settlement-end-date'),
      deposit: at('deposit-date'),
      amount: at('amount'),
      transaction: at('transaction-type'),
      type: at('amount-type'),
      line: at('amount-description'),
      day: at('posted-date'),
      time: at('posted-date-time'),
      sku: at('sku'),
      order: at('order-id'),
      quantity: at('quantity-purchased'),
    };
    this.width = names.length;
  }

  private begin(id: string): Open {
    const known = this.ledger.payouts.find((x) => x.id === id && x.channel === 'amazon');
    const p: Open = {
      position: this.ledger.payouts.length,
      id,
      start: '',
      end: '',
      deposit: '',
      currency: '',
      stated: null,
      sum: 0,
      lines: 0,
      skip: known !== undefined,
    };
    if (!known)
      this.ledger.payouts.push({
        id,
        channel: 'amazon',
        start: '',
        end: '',
        deposit: '',
        currency: '',
        stated: null,
        sum: 0,
        lines: 0,
        file: this.file,
      });
    this.open.set(id, p);
    return p;
  }

  end(): readonly Payout[] {
    if (this.rest !== '') {
      this.line(this.rest);
      this.rest = '';
    }
    const mine: Payout[] = [];
    if (!this.stopped && this.open.size === 0) this.troubles.push({ what: 'empty' });
    const day = (s: string) => {
      const n = toDay(s);
      if (n === null && s !== '')
        this.troubles.push({ what: 'badDate', row: 2, text: s.slice(0, 40) });
      return n === null ? '' : isoDay(n);
    };
    for (const p of this.open.values()) {
      if (p.skip) {
        const known = this.ledger.payouts.find((x) => x.id === p.id);
        this.troubles.push(
          known && known.sum !== p.sum
            ? { what: 'readDifferently', payout: p.id, before: known.sum, now: p.sum }
            : { what: 'alreadyRead', payout: p.id },
        );
        continue;
      }
      const done: Payout = {
        id: p.id,
        channel: 'amazon',
        start: day(p.start),
        end: day(p.end),
        deposit: day(p.deposit),
        currency: p.currency,
        stated: p.stated,
        sum: p.sum,
        lines: p.lines,
        file: this.file,
      };
      this.ledger.payouts[p.position] = done;
      mine.push(done);
      if (p.stated === null) this.troubles.push({ what: 'noTotal', payout: p.id });
      const by = p.stated === null ? 0 : p.sum - p.stated;
      const twice = by === 0 ? null : doubledLines(this.ledger, p.position);
      if (twice)
        this.troubles.push({
          what: 'doubled',
          payout: p.id,
          ...twice,
          settles: by === twice.amount,
        });
      if (by !== 0)
        this.troubles.push({ what: 'doesNotMatch', payout: p.id, by, currency: p.currency });
    }
    return mine;
  }
}
const isoDay = dayText;

/** Only looked for when a payout doesn't add up: the same charge on the same order, printed again. */
function doubledLines(ledger: Ledger, payout: number): { lines: number; amount: Cents } | null {
  const seen = new Set<string>();
  let lines = 0;
  let amount = 0;
  ledger.each((_, cents, __, sku, day, quantity, order, p, kind) => {
    if (p !== payout || order < 0) return;
    const print = `${order}|${sku}|${kind}|${cents}|${day}|${quantity}`;
    if (seen.has(print)) {
      lines++;
      amount += cents;
    } else seen.add(print);
  });
  return lines > 0 ? { lines, amount } : null;
}

function unquote(text: string, delimiter: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i <= text.length) {
    if (text[i] === '"') {
      let cell = '';
      i++;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q < 0) {
          cell += text.slice(i);
          i = text.length;
          break;
        }
        cell += text.slice(i, q);
        i = q + 1;
        if (text[i] !== '"') break;
        cell += '"';
        i++;
      }
      out.push(cell);
      i = text.indexOf(delimiter, i);
      if (i < 0) break;
      i++;
    } else {
      const j = text.indexOf(delimiter, i);
      out.push(j < 0 ? text.slice(i) : text.slice(i, j));
      if (j < 0) break;
      i = j + 1;
    }
  }
  return out;
}

/** Payouts of one channel and currency should follow each other. A hole means a file is missing. */
export function missingDays(payouts: readonly Payout[]): Trouble[] {
  const out: Trouble[] = [];
  const groups = new Map<string, Payout[]>();
  for (const p of payouts) {
    if (!p.start || !p.end) continue;
    const k = `${p.channel}|${p.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => (a.start < b.start ? -1 : 1));
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]];
      if (!a || !b) continue;
      const days = dayNumber(b.start) - dayNumber(a.end);
      if (days > 1) out.push({ what: 'gap', from: a.end, to: b.start });
      if (days < -1) out.push({ what: 'overlap', from: b.start, to: a.end });
    }
  }
  return out;
}
