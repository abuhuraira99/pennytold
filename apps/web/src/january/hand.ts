import { signal } from '@preact/signals';
import { check, MOMENTS_2027, type Checked, type CheckItem } from '@pennytold/engine/january';
import { usFees } from '@pennytold/fees';
import { isPast, today } from './state.ts';

/** One product typed by hand. Kept as text, because half a number is a normal thing to have typed. */
export interface Hand {
  readonly price: string;
  readonly cost: string;
  readonly long: string;
  readonly wide: string;
  readonly thin: string;
  readonly ounces: string;
  readonly category: string;
}
const EXAMPLE: Hand = {
  price: '13.49',
  cost: '7.60',
  long: '8.6',
  wide: '5.9',
  thin: '0.7',
  ounces: '5.6',
  category: 'Home and Kitchen',
};
/** A product can come along in the address, from the first page or from a link somebody was sent. */
const asked = new URLSearchParams(location.search);
export const hand = signal<Hand>(
  asked.has('price')
    ? (Object.fromEntries(
        Object.entries(EXAMPLE).map(([k, v]) => [
          k,
          (asked.get(k) ?? (k === 'category' ? v : '')).slice(0, 60),
        ]),
      ) as unknown as Hand)
    : EXAMPLE,
);
export { isPast };

const read = (s: string): number | null => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};
export function itemOf(h: Hand): CheckItem {
  const [price, cost, a, b, c, ounces] = [h.price, h.cost, h.long, h.wide, h.thin, h.ounces].map(
    read,
  );
  const money = (n: number | null | undefined) => (n ? Math.round(n * 100) * 10_000 : null);
  return {
    id: 'typed',
    name: 'The product you typed',
    price: money(price),
    cost: h.cost.trim() === '0' ? 0 : money(cost),
    parcel: a && b && c && ounces ? { sides: [a, b, c], ounces } : null,
    category: h.category,
    type: h.category === 'Clothing and Accessories' ? 'apparel' : 'nonApparel',
    ads: null,
    returnRate: null,
    unitsPerMonth: null,
    stock: null,
  };
}
export const showHand = signal<Checked | null>(null);
export function handItem(): void {
  const item = itemOf(hand.value);
  showHand.value = item.price && item.parcel ? check(usFees, item, MOMENTS_2027(today)) : null;
}
handItem();
