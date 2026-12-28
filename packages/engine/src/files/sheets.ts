import type { Micros } from '@pennytold/fees';
import type { BoxChange, Checked, CheckItem, Pile } from '../january.ts';

/** Sheets to take away. A leading =, + or @ is kept from becoming a formula in Excel. */
const cell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (m: Micros | null | undefined) =>
  m === null || m === undefined ? null : Number((m / 1_000_000).toFixed(2));
export const PILES: Readonly<Record<Pile, string>> = {
  nowLosing: 'Now losing',
  alreadyLosing: 'Was losing already',
  thinner: 'Thinner',
  fine: 'Fine',
  cantTell: 'Can’t tell',
};
const side: Readonly<Record<BoxChange['what'], string>> = {
  shortest: 'thinnest side',
  median: 'middle side',
  longest: 'longest side',
  weight: 'weight',
};
/** "Thinnest side from 0.76 to 0.75 in: 21 cents less" */
export function boxWords(b: Pick<BoxChange, 'what' | 'from' | 'to' | 'saves'>): string {
  const unit = b.what === 'weight' ? 'oz' : 'in';
  const n = (x: number) => String(Number(x.toFixed(2)));
  return `${side[b.what]} from ${n(b.from)} to ${n(b.to)} ${unit}: ${(b.saves / 1_000_000).toFixed(2)} less`;
}
export function checkSheet(list: readonly Checked[]): string {
  const head = [
    'SKU',
    'ASIN',
    'Product',
    'Pile',
    'Price',
    'Your cost',
    'Delivery fee, normal 2026',
    'Delivery fee today',
    'Delivery fee from 15 January',
    'Left per sale at normal 2026 fees',
    'Left per sale today',
    'Left per sale in 2027',
    'Change per sale',
    'Units per month',
    'Change per month',
    'Price that restores it',
    'Price that breaks even',
    'Most for ads per sale',
    'Nearest cheaper box',
    'Amazon’s own estimate',
    'Missing',
  ];
  const rows = list.map((c) => [
    c.item.id,
    c.item.asin,
    c.item.name,
    PILES[c.pile],
    money(c.item.price),
    money(c.item.cost),
    money(c.before?.delivery.total),
    money(c.today?.delivery.total),
    money(c.after?.delivery.total),
    money(c.before?.left),
    money(c.today?.left),
    money(c.after?.left),
    money(c.change),
    c.item.unitsPerMonth,
    money(c.perMonth),
    money(c.restore),
    money(c.breakEven),
    money(c.mostForAds),
    c.boxes[0] ? boxWords(c.boxes[0]) : null,
    c.amazon,
    c.missing.join(' and '),
  ]);
  // The mark at the start tells Excel that the file is UTF-8.
  return '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
/** The products that still need a cost, ready to be filled in and dropped back. */
export function costSheet(items: readonly CheckItem[]): string {
  const rows = [...items].sort(
    (a, b) =>
      Number(a.cost !== null) - Number(b.cost !== null) ||
      (b.unitsPerMonth ?? 0) - (a.unitsPerMonth ?? 0),
  );
  return (
    '\ufeff' +
    [
      ['SKU', 'Product', 'Price', 'Landed cost'],
      ...rows.map((i) => [i.id, i.name, money(i.price), money(i.cost)]),
    ]
      .map((r) => r.map(cell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}
