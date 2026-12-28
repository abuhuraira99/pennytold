import type { Business, History } from './business.ts';
import { dayAfter, daysBetween } from './business.ts';

/** Writes what Amazon would have paid an invented business, in the layout of its settlement report V2. */

export const COLUMNS = [
  'settlement-id',
  'settlement-start-date',
  'settlement-end-date',
  'deposit-date',
  'total-amount',
  'currency',
  'transaction-type',
  'order-id',
  'merchant-order-id',
  'adjustment-id',
  'shipment-id',
  'marketplace-name',
  'amount-type',
  'amount-description',
  'amount',
  'fulfillment-id',
  'posted-date',
  'posted-date-time',
  'order-item-code',
  'merchant-order-item-id',
  'merchant-adjustment-item-id',
  'sku',
  'quantity-purchased',
  'promotion-id',
] as const;

export interface WriteLine {
  readonly transaction: string;
  readonly type: string;
  readonly line: string;
  readonly cents: number;
  readonly day: string;
  readonly order?: string;
  readonly sku?: string;
  readonly quantity?: number;
}
export interface WritePayout {
  readonly id: string;
  readonly start: string;
  readonly end: string;
  readonly deposit: string;
  readonly currency: string;
  readonly lines: readonly WriteLine[];
}
export function money(cents: number, digits = 2, comma = false): string {
  const s = String(Math.abs(cents)).padStart(digits + 1, '0');
  const text = digits === 0 ? s : `${s.slice(0, -digits)}${comma ? ',' : '.'}${s.slice(-digits)}`;
  return cents < 0 ? `-${text}` : text;
}
export function settlementText(
  p: WritePayout,
  o: { digits?: number; comma?: boolean; total?: number } = {},
): string {
  const digits = o.digits ?? 2;
  const total = o.total ?? p.lines.reduce((a, l) => a + l.cents, 0);
  const row = (cells: Partial<Record<(typeof COLUMNS)[number], string>>) =>
    COLUMNS.map((c) => cells[c] ?? '').join('\t');
  const out = [
    COLUMNS.join('\t'),
    row({
      'settlement-id': p.id,
      'settlement-start-date': `${p.start} 00:00:00 UTC`,
      'settlement-end-date': `${p.end} 00:00:00 UTC`,
      'deposit-date': `${p.deposit} 00:00:00 UTC`,
      'total-amount': money(total, digits, o.comma),
      currency: p.currency,
    }),
  ];
  let code = 0;
  for (const l of p.lines)
    out.push(
      row({
        'settlement-id': p.id,
        'transaction-type': l.transaction,
        'order-id': l.order ?? '',
        'merchant-order-id': l.order ?? '',
        'marketplace-name': l.order ? 'Amazon.com' : '',
        'amount-type': l.type,
        'amount-description': l.line,
        amount: money(l.cents, digits, o.comma),
        'fulfillment-id': l.order ? 'AFN' : '',
        'posted-date': l.day,
        'posted-date-time': `${l.day} 09:${String(code % 60).padStart(2, '0')}:00 UTC`,
        'order-item-code': l.order ? String(60_000_000_000_000 + ++code) : '',
        sku: l.sku ?? '',
        'quantity-purchased': l.quantity ? String(l.quantity) : '',
      }),
    );
  return out.join('\r\n') + '\r\n';
}

/** Days between a sale and the day Amazon lets go of the money: two to deliver, seven to wait. */
export const HELD_DAYS = 9;

/** All payouts of a business. Sales show up once they are released, bills on the day they are charged. */
export function payouts(h: History, until = h.business.days + 60): WritePayout[] {
  const b: Business = h.business;
  // Every shop has payout numbers of its own, as in real life.
  const own = [...b.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 900_000, 7);
  const lines: { on: number; line: WriteLine }[] = [];
  const put = (on: number, l: Omit<WriteLine, 'day'>, day = on) =>
    lines.push({ on, line: { ...l, day: dayAfter(b.start, day) } });
  for (const e of h.events) {
    const at = { order: e.order, sku: e.sku };
    if (e.kind === 'sale') {
      const on = e.day + HELD_DAYS;
      const o = { transaction: 'Order', ...at };
      put(on, { ...o, type: 'ItemPrice', line: 'Principal', cents: e.price, quantity: 1 }, e.day);
      if (e.tax) {
        put(on, { ...o, type: 'ItemPrice', line: 'Tax', cents: e.tax }, e.day);
        put(
          on,
          {
            ...o,
            type: 'ItemWithheldTax',
            line: 'MarketplaceFacilitatorTax-Principal',
            cents: -e.tax,
          },
          e.day,
        );
      }
      put(on, { ...o, type: 'ItemFees', line: 'Commission', cents: -e.commission }, e.day);
      if (e.closing)
        put(on, { ...o, type: 'ItemFees', line: 'VariableClosingFee', cents: -e.closing }, e.day);
      put(
        on,
        { ...o, type: 'ItemFees', line: 'FBAPerUnitFulfillmentFee', cents: -e.delivery },
        e.day,
      );
    } else {
      const o = { transaction: 'Refund', ...at };
      put(e.day, { ...o, type: 'ItemPrice', line: 'Principal', cents: -e.price, quantity: 1 });
      if (e.tax) {
        put(e.day, { ...o, type: 'ItemPrice', line: 'Tax', cents: -e.tax });
        put(e.day, {
          ...o,
          type: 'ItemWithheldTax',
          line: 'MarketplaceFacilitatorTax-Principal',
          cents: e.tax,
        });
      }
      put(e.day, { ...o, type: 'ItemFees', line: 'Commission', cents: e.commissionBack });
      if (e.admin)
        put(e.day, { ...o, type: 'ItemFees', line: 'RefundCommission', cents: -e.admin });
      if (e.processing)
        put(e.day + 4, {
          transaction: 'other-transaction',
          type: 'other-transaction',
          line: 'FBACustomerReturnPerUnitFee',
          sku: e.sku,
          cents: -e.processing,
        });
    }
  }
  for (const [month, bySku] of h.shelf) {
    const sum = Math.round([...bySku.values()].reduce((a, x) => a + x, 0));
    const next = daysBetween(b.start, `${month}-28`) + 14;
    if (sum)
      put(next, {
        transaction: 'other-transaction',
        type: 'other-transaction',
        line: 'Storage Fee',
        cents: -sum,
      });
  }
  for (const [month, bySku] of h.ads) {
    const first = daysBetween(b.start, `${month}-01`);
    const sum = [...bySku.values()].reduce((a, x) => a + x, 0) + (h.brandAds.get(month) ?? 0);
    const half = Math.round(sum / 2);
    if (sum) {
      put(first + 14, {
        transaction: 'ServiceFee',
        type: 'Cost of Advertising',
        line: 'TransactionTotalAmount',
        cents: -half,
      });
      put(first + 27, {
        transaction: 'ServiceFee',
        type: 'Cost of Advertising',
        line: 'TransactionTotalAmount',
        cents: -(sum - half),
      });
    }
    put(first + 2, {
      transaction: 'other-transaction',
      type: 'other-transaction',
      line: 'Subscription Fee',
      cents: -3999,
    });
  }
  lines.sort((x, y) => x.on - y.on);
  const out: WritePayout[] = [];
  let reserve = 0;
  for (let from = 0, n = 0; from <= until; from += 14, n++) {
    const mine = lines.filter((l) => l.on >= from && l.on < from + 14).map((l) => l.line);
    const start = dayAfter(b.start, from);
    const end = dayAfter(b.start, from + 14);
    if (reserve)
      mine.push({
        transaction: 'other-transaction',
        type: 'other-transaction',
        line: 'Previous Reserve Amount Balance',
        cents: reserve,
        day: start,
      });
    const sum = mine.reduce((a, l) => a + l.cents, 0);
    // A payout can't be negative. What is owed waits for the next one.
    reserve = sum < 0 ? sum : Math.round(sum * 0.03);
    if (reserve)
      mine.push({
        transaction: 'other-transaction',
        type: 'other-transaction',
        line: 'Current Reserve Amount',
        cents: -reserve,
        day: dayAfter(b.start, from + 13),
      });
    if (mine.length)
      out.push({
        id: String(21_400_000_000 + own * 1000 + n * 7),
        start,
        end,
        deposit: dayAfter(b.start, from + 16),
        currency: 'USD',
        lines: mine,
      });
  }
  return out;
}
