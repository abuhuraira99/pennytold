import type { Cents, Micros } from '../money.ts';
import { round } from '../money.ts';
import type { Batch } from '../books/costs.ts';
import { toDay } from '../books/amazon.ts';
import { dayText } from '../books/ledger.ts';
import type { Result } from '../books/results.ts';
import { key, number } from './text.ts';

/** Files that Pennytold shares with other tools. The formats are written down in docs/file-formats.md. */

export interface Refused {
  readonly line: number;
  readonly why: 'noSku' | 'badDay' | 'badAmount' | 'noRate' | 'badMonth';
  readonly text: string;
}
const finder = (header: readonly string[]) => {
  const keys = header.map(key);
  return (...names: string[]) => names.map((n) => keys.indexOf(n)).find((i) => i >= 0) ?? -1;
};
const micros = (n: number): Micros => round(n * 1_000_000);

/** One line per delivery. Amounts in another currency need the rate of that day. */
export function readBatches(
  rows: readonly (readonly string[])[],
  home = 'USD',
): { batches: Batch[]; refused: Refused[] } | null {
  // A title above the table is fine, so the header is looked for in the first rows.
  const top = Math.max(
    0,
    rows.slice(0, 12).findIndex((r) => {
      const f = finder(r);
      return (
        f('sku', 'seller-sku', 'msku', 'asin') >= 0 &&
        f('day', 'date', 'arrived', 'available-from') >= 0
      );
    }),
  );
  const at = finder(rows[top] ?? []);
  const c = {
    sku: at('sku', 'seller-sku', 'msku', 'asin'),
    day: at('day', 'date', 'arrived', 'available-from'),
    units: at('units', 'quantity', 'qty'),
    goods: at('goods', 'unit-cost', 'cost', 'product-cost'),
    freight: at('freight', 'shipping'),
    duty: at('duty', 'duties'),
    prep: at('prep', 'prep-cost'),
    currency: at('currency'),
    rate: at('rate', 'exchange-rate'),
  };
  if (c.sku < 0 || c.day < 0 || c.goods < 0) return null;
  const batches: Batch[] = [];
  const refused: Refused[] = [];
  rows.slice(top + 1).forEach((r, i) => {
    const get = (k: number) => (k < 0 ? '' : (r[k] ?? '').trim());
    if (r.every((x) => x.trim() === '')) return;
    const line = top + i + 2;
    const no = (why: Refused['why'], text: string) => refused.push({ line, why, text });
    const sku = get(c.sku);
    if (!sku) return no('noSku', r.join(' ').slice(0, 60));
    const day = toDay(get(c.day));
    if (day === null) return no('badDay', get(c.day));
    const goods = number(get(c.goods));
    if (goods === null || goods < 0) return no('badAmount', get(c.goods));
    const extra = (k: number): number | null => (get(k) === '' ? 0 : number(get(k)));
    const [freight, duty, prep] = [extra(c.freight), extra(c.duty), extra(c.prep)];
    if (freight === null || duty === null || prep === null)
      return no('badAmount', [get(c.freight), get(c.duty), get(c.prep)].join(' '));
    const currency = (get(c.currency) || home).toUpperCase();
    const rate = currency === home ? 1 : number(get(c.rate));
    if (rate === null || rate <= 0) return no('noRate', currency);
    const units = get(c.units) === '' ? null : number(get(c.units));
    batches.push({
      sku,
      day: dayText(day),
      units: units === null ? null : Math.round(units),
      goods: micros(goods * rate),
      // Freight, duty and prep are paid at home, so only the goods are exchanged.
      freight: micros(freight),
      duty: micros(duty),
      prep: micros(prep),
      ...(currency !== home
        ? { paid: { currency, each: micros(goods), rate, on: dayText(day) } }
        : {}),
    });
    return undefined;
  });
  return { batches, refused };
}

/** Advertising by product and month, from Negsift or any other tool. In cents, by month and SKU. */
export function readAds(
  rows: readonly (readonly string[])[],
): { ads: Map<string, Map<string, Cents>>; refused: Refused[] } | null {
  const at = finder(rows[0] ?? []);
  const [month, sku, spend] = [
    at('month', 'date'),
    at('sku', 'advertised-sku', 'asin', 'advertised-asin'),
    at('spend', 'cost', 'total-spend'),
  ];
  if (month < 0 || sku < 0 || spend < 0) return null;
  const ads = new Map<string, Map<string, Cents>>();
  const refused: Refused[] = [];
  rows.slice(1).forEach((r, i) => {
    if (r.every((x) => x.trim() === '')) return;
    const m = /^(\d{4})-(\d{2})/.exec((r[month] ?? '').trim());
    const id = (r[sku] ?? '').trim();
    const n = number(r[spend]);
    if (!m) refused.push({ line: i + 2, why: 'badMonth', text: r[month] ?? '' });
    else if (!id) refused.push({ line: i + 2, why: 'noSku', text: r.join(' ').slice(0, 60) });
    else if (n === null) refused.push({ line: i + 2, why: 'badAmount', text: r[spend] ?? '' });
    else {
      const row = ads.get(m[0]) ?? new Map<string, Cents>();
      row.set(id, (row.get(id) ?? 0) + round(n * 100));
      ads.set(m[0], row);
    }
  });
  return { ads, refused };
}

/** A name that begins like a formula must not become one in a spreadsheet. */
export const csvCell = (s: string): string => {
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(?:\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const cell = csvCell;
const file = (rows: readonly (readonly string[])[]): string =>
  `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
const each = (m: Micros, units: number): string => (m / Math.max(1, units) / 1_000_000).toFixed(2);

/** For Negsift: the most one sale can carry in advertising before nothing is left. */
export function adLimitFile(list: readonly Result[]): string {
  const rows = list.flatMap((r) => {
    if (!r.left || r.units === 0) return [];
    const ads =
      r.shares
        .filter((s) => /advert/i.test(`${s.bill.id} ${s.bill.name}`))
        .reduce((a, s) => a + s.best, 0) - (r.printed.adverts ?? 0);
    const most = (x: Micros) => each(Math.max(0, x + ads), r.units);
    return [[r.month, r.sku, most(r.left.best), most(r.left.low)]];
  });
  return file([['month', 'sku', 'most_per_sale', 'low'], ...rows]);
}
/** For LotSieve: what the goods of each supplier really left. Products without a cost aren't in it. */
export function supplierFile(
  list: readonly Result[],
  supplier: (sku: string) => string | null,
): string {
  const rows = list.flatMap((r) => {
    const s = supplier(r.sku);
    if (!s || !r.left || r.units === 0) return [];
    return [
      [
        r.month,
        s,
        r.sku,
        String(r.units),
        each(r.left.best, r.units),
        each(r.left.low, r.units),
        each(r.left.high, r.units),
        r.verdict,
      ],
    ];
  });
  return file([
    ['month', 'supplier', 'sku', 'units', 'kept_per_unit', 'low', 'high', 'verdict'],
    ...rows,
  ]);
}
