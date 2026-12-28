import { key, delimiterOf, eachRow } from '../files/text.ts';
import { dayNumber, dayText, type Channel, type Ledger } from './ledger.ts';
import { minorDigits, toDay, toMinor, type Trouble } from './amazon.ts';
import type { Place } from './places.ts';

/**
 * Payout exports of other channels, turned into the same kind of lines. Column names come from each
 * company's own help pages (docs/file-formats.md). None of them was tried with a real account.
 */
interface Shape {
  readonly channel: Channel;
  /** Columns that together tell this file from every other. */
  readonly needs: readonly string[];
  read(get: (name: string) => string, row: number): Read | null;
}
interface Read {
  readonly payout: string;
  readonly deposit: string;
  readonly currency: string;
  readonly day: string;
  readonly order: string;
  readonly sku: string;
  readonly quantity: number;
  readonly transaction: string;
  readonly parts: readonly {
    readonly line: string;
    readonly text: string;
    readonly place: Place | null;
    readonly minus?: boolean;
  }[];
  /** The net the file prints for this row, to check the parts against. */
  readonly net?: string;
}
export const SHOPIFY_ORDERS = 'Shopify orders';
const WAITING = 'waiting';
const SHOPIFY: Shape = {
  channel: 'shopify',
  needs: ['payout-id', 'type', 'amount', 'fee', 'net', 'payout-date'],
  read(get) {
    const type = get('type').toLowerCase();
    // "adjustment" can be a fee, a credit or a loan payment, so it isn't placed.
    const place: Record<string, Place> = {
      charge: 'price',
      refund: 'refund',
      'refund-failure': 'refund',
      chargeback: 'refund',
      'chargeback-won': 'refund',
      'shop-cash-credit': 'price',
      'reserved-funds': 'held',
      'marketplace-sales-tax': 'tax',
      'bill-payment': 'plan',
      'bill-refund': 'plan',
      payout: 'moved',
    };
    return {
      payout: get('payout-id') || WAITING,
      deposit: get('payout-date'),
      currency: get('currency') || 'USD',
      day: get('transaction-date'),
      order: get('order'),
      // Shopify's payouts name no product. Its orders stand together as one, without a cost.
      sku: get('order') ? SHOPIFY_ORDERS : '',
      quantity: type === 'charge' ? 1 : 0,
      transaction: type,
      parts: [
        { line: 'amount', text: get('amount'), place: place[key(type)] ?? null },
        { line: 'fee', text: get('fee'), place: 'commission', minus: true },
      ],
      net: get('net'),
    };
  },
};
const WALMART: Shape = {
  channel: 'walmart',
  needs: ['transaction-type', 'amount-type', 'amount', 'period-end-date'],
  read(get) {
    const type = get('amount-type').toLowerCase();
    const t = get('transaction-type').toLowerCase();
    const refund = /refund|return/.test(t);
    const place: Place | null = /tax/.test(type)
      ? 'tax'
      : /product price|item price/.test(type)
        ? refund
          ? 'refund'
          : 'price'
        : /shipping|delivery/.test(type) && !/fee|wfs/.test(type)
          ? refund
            ? 'refund'
            : 'extras'
          : /commission|referral/.test(type)
            ? 'commission'
            : /storage/.test(`${type} ${t}`)
              ? 'shelf'
              : /fulfillment|wfs/.test(`${type} ${t}`)
                ? 'delivery'
                : /advert|sponsored|connect/.test(`${type} ${t}`)
                  ? 'adverts'
                  : /reserve|deposit|hold/.test(`${type} ${t}`)
                    ? 'held'
                    : null;
    return {
      payout: `${get('period-start-date')} ${get('period-end-date')}`,
      deposit: get('period-end-date'),
      currency: get('currency') || 'USD',
      day: get('transaction-posted-timestamp') || get('transaction-date') || get('period-end-date'),
      order: get('customer-order') || get('purchase-order'),
      sku: get('partner-item-id') || get('sku'),
      quantity: Number(get('ship-qty')) || 1,
      transaction: get('transaction-type'),
      parts: [{ line: get('amount-type'), text: get('amount'), place }],
    };
  },
};
const EBAY: Shape = {
  channel: 'ebay',
  needs: ['type', 'net-amount', 'payout-id'],
  read(get) {
    const type = get('type').toLowerCase();
    const none = (s: string) => (s === '--' ? '' : s);
    const main: Place | null =
      type === 'order'
        ? 'price'
        : type === 'refund' || type === 'claim' || type === 'payment dispute'
          ? 'refund'
          : type === 'hold'
            ? 'held'
            : type === 'payout' || type === 'transfer'
              ? 'moved'
              : /shipping label/.test(type)
                ? 'delivery'
                : /fee/.test(type)
                  ? 'commission'
                  : null;
    const back = type !== 'order';
    const parts: Read['parts'][number][] = [];
    const add = (name: string, place: Place | null) => {
      const text = none(get(name));
      if (text) parts.push({ line: name, text, place });
    };
    if (type === 'order' || type === 'refund') {
      add('item-subtotal', back ? 'refund' : 'price');
      add('shipping-and-handling', back ? 'refund' : 'extras');
      add('seller-collected-tax', 'tax');
      add('ebay-collected-tax', 'tax');
      add('final-value-fee-fixed', 'commission');
      add('final-value-fee-variable', 'commission');
      add('regulatory-operating-fee', 'commission');
      add('very-high-item-not-as-described-fee', 'commission');
      add('below-standard-performance-fee', 'commission');
      add('international-fee', 'commission');
      add('promoted-listings-fee', 'adverts');
    } else
      parts.push({
        // Two fees of one type can be two different things, so the description belongs to the name.
        line: [get('type'), none(get('description'))].filter(Boolean).join(': '),
        text: none(get('net-amount')),
        place: /ad fee|promoted/.test(get('description').toLowerCase()) ? 'adverts' : main,
      });
    return {
      payout: none(get('payout-id')) || WAITING,
      deposit: none(get('payout-date')),
      currency: none(get('payout-currency')) || 'USD',
      day: get('transaction-creation-date'),
      order: none(get('order-number')),
      sku: none(get('custom-label')) || none(get('item-id')),
      quantity: Number(none(get('quantity'))) || (type === 'order' ? 1 : 0),
      transaction: get('type'),
      parts,
      net: none(get('net-amount')),
    };
  },
};
const SHAPES = [SHOPIFY, EBAY, WALMART];
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** "Dec 3, 2026" as eBay writes it, or any form Amazon uses. */
function anyDay(s: string): number | null {
  const m = /^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})/.exec(s.trim());
  if (!m) return toDay(s);
  const month = MONTHS.indexOf((m[1] ?? '').toLowerCase()) + 1;
  return month
    ? dayNumber(`${m[3]}-${String(month).padStart(2, '0')}-${(m[2] ?? '').padStart(2, '0')}`)
    : null;
}

export function shapeOf(text: string): Channel | null {
  return find(text)?.shape.channel ?? null;
}
function find(
  text: string,
): { shape: Shape; delimiter: string; header: string[]; skip: number } | null {
  // eBay puts a dozen lines of notes above the table.
  const delimiter = delimiterOf(
    text
      .split(/\r?\n/)
      .slice(0, 30)
      .find((l) => /payout|amount/i.test(l) && l.split(/[,\t;]/).length > 5) ?? text.slice(0, 2000),
  );
  let found: ReturnType<typeof find> = null;
  eachRow(text.slice(0, 40_000), delimiter, (cells, line) => {
    if (found) return;
    const header = cells.map(key);
    const shape = SHAPES.find((s) => s.needs.every((c) => header.includes(c)));
    if (shape) found = { shape, delimiter, header, skip: line };
  });
  return found;
}

/** Reads a whole export into the ledger. A row whose parts don't add up to its net is reported. */
export function readChannel(ledger: Ledger, file: string, text: string): Trouble[] {
  const f = find(text);
  if (!f) return [{ what: 'missingColumns', columns: [], found: [] }];
  const troubles: Trouble[] = [];
  const { shape, header } = f;
  const at = new Map(header.map((h, i) => [h, i]));
  /** Places of this channel's payouts, those of earlier files included. */
  const places = new Map<string, number>();
  ledger.payouts.forEach((p, i) => {
    if (p.channel === shape.channel) places.set(`${p.id}|${p.currency}`, i);
  });
  const touched = new Map<number, string>();
  const payoutOf = (r: Read): number => {
    const id = `${r.payout}|${r.currency}`;
    let i = places.get(id);
    if (i === undefined) {
      i = ledger.payouts.length;
      ledger.payouts.push({
        id: r.payout,
        channel: shape.channel,
        start: '',
        end: '',
        deposit: '',
        currency: r.currency,
        stated: null,
        sum: 0,
        lines: 0,
        file,
      });
      places.set(id, i);
    }
    if (!touched.has(i) || r.deposit) touched.set(i, r.deposit);
    return i;
  };
  // How often this very row was seen in this file. Two equal rows in one file are two sales.
  const times = new Map<string, number>();
  let old = 0;
  const ids = new Set<string>();
  let fresh = 0;
  let moved = 0;
  eachRow(text, f.delimiter, (cells, n) => {
    if (n <= f.skip) return;
    const r = shape.read((name) => (cells[at.get(name) ?? -1] ?? '').trim(), n);
    if (!r) return;
    const digits = minorDigits(r.currency);
    const day = anyDay(r.day);
    if (day === null) troubles.push({ what: 'badDate', row: n, text: r.day });
    const parts: { kind: number; cents: number; price: boolean }[] = [];
    let sum = 0;
    for (const part of r.parts) {
      if (part.text === '') continue;
      const v = toMinor(part.text, digits, 'point');
      if (!v) {
        troubles.push({ what: 'badAmount', row: n, text: part.text });
        continue;
      }
      const cents = part.minus ? 0 - v.amount : v.amount;
      sum += cents;
      if (cents !== 0)
        parts.push({
          kind: ledger.kindId(
            `${shape.channel}: ${r.transaction}`,
            shape.channel,
            part.line,
            part.place,
          ),
          cents,
          price: part.place === 'price',
        });
    }
    if (r.net) {
      const net = toMinor(r.net, digits, 'point');
      if (net && net.amount !== sum)
        troubles.push({
          what: 'doesNotMatch',
          payout: `${r.payout}, row ${n}`,
          by: sum - net.amount,
          currency: r.currency,
        });
    }
    // The payout isn't part of the name, because a waiting row gets one later.
    const print = [
      shape.channel,
      r.transaction,
      r.order,
      r.sku,
      day,
      r.currency,
      ...parts.map((p) => `${p.kind}=${p.cents}`),
    ].join('|');
    const k = times.get(print) ?? 0;
    times.set(print, k + 1);
    const before = ledger.rows.get(print) ?? [];
    const known = before[k];
    if (known) {
      old++;
      ids.add(r.payout);
      const p = ledger.payouts[known.payout];
      if (p?.id === WAITING && r.payout !== WAITING) {
        const to = payoutOf(r);
        ledger.move(known.from, known.to, to);
        touched.set(known.payout, touched.get(known.payout) ?? '');
        known.payout = to;
        moved++;
      }
      return;
    }
    fresh++;
    const position = payoutOf(r);
    const from = ledger.size;
    for (const p of parts)
      ledger.add(position, p.kind, day ?? 0, r.sku, r.order, p.price ? r.quantity : 0, p.cents, n);
    before.push({ payout: position, from, to: ledger.size });
    ledger.rows.set(print, before);
  });
  if (old > 0 && fresh === 0 && moved === 0)
    troubles.push({ what: 'alreadyRead', payout: [...ids].join(', ') });
  // Payouts that got lines, or gave some away, are added up again.
  const sums = new Map(
    [...touched.keys()].map((i) => [i, { sum: 0, lines: 0, first: Infinity, last: 0 }]),
  );
  ledger.each((_, cents, __, ___, day, ____, _____, payout) => {
    const s = sums.get(payout);
    if (!s) return;
    s.sum += cents;
    s.lines++;
    if (day > 0) {
      s.first = Math.min(s.first, day);
      s.last = Math.max(s.last, day);
    }
  });
  for (const [i, s] of sums) {
    const p = ledger.payouts[i];
    if (!p) continue;
    const paid = anyDay(touched.get(i) ?? '');
    ledger.payouts[i] = {
      ...p,
      start: s.first === Infinity ? '' : dayText(s.first),
      end: s.last ? dayText(s.last) : '',
      deposit: paid === null ? p.deposit : dayText(paid),
      sum: s.sum,
      lines: s.lines,
    };
  }
  return troubles;
}
