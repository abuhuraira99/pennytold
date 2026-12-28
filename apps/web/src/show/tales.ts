import { usd as money } from '../words.ts';
import type { Kind } from './words.ts';

export interface Part {
  readonly id: string;
  readonly cents: number;
  readonly kind: Kind;
}
export interface Goods {
  readonly sku: string;
  readonly name: string;
  readonly price: number;
  readonly sold: number;
  readonly back: number;
  readonly early: number;
  readonly dashboard: number;
  readonly parts: readonly Part[];
  readonly left: number;
  readonly without: readonly number[];
}
export interface Told {
  readonly id: string;
  readonly owner: string;
  readonly shop: string;
  readonly products: readonly Goods[];
  readonly go: string;
  readonly looksWorst: string;
}

export const usd = (cents: number): string => money(cents * 10_000);
/** "61 cents" or "$3.10", without a sign. */
export const say = (cents: number): string => {
  const a = Math.abs(cents);
  return a < 100 ? `${a} cent${a === 1 ? '' : 's'}` : usd(a);
};
const low = (g: Goods): string => g.name.toLowerCase();
const an = (g: Goods): string => `${/^[aeiou]/i.test(g.name) ? 'an' : 'a'} ${low(g)}`;
const cents = (g: Goods, id: string): number => g.parts.find((p) => p.id === id)?.cents ?? 0;

/** What fooled the dashboard, or that nothing did. Every figure comes from the shop's own month. */
interface Tale {
  readonly why: (go: Goods) => string;
  /** What the owner says in December, after your choice and after the other one. */
  readonly wrong: string;
  readonly right: string;
}
export const TALES: Readonly<Record<string, Tale>> = {
  'hollow-pine': {
    why: (g) =>
      `The dashboard closed September too early. Nearly one lunch box in ${Math.round(g.sold / g.back)} came back, most of them weeks later. It still used the maker’s old price. And it let the teapot pay for adverts that had really sold lunch boxes.`,
    wrong: 'I kept the busy one and let go of the one that paid.',
    right: 'I nearly sent the teapot away.',
  },
  'little-harbour': {
    why: () =>
      'The dashboard split the freight bill by sales. But one bird house takes the room of 23 bike bells, so the bells and the lanterns were paying for its passage.',
    wrong: 'I was shipping air, and the small things paid for it.',
    right: 'Small boxes. I should have looked at the boxes.',
  },
  'copper-lane': {
    why: (g) =>
      `Nothing was hidden here. The puzzle looked bad and it is bad: ${say(cents(g, 'maker'))} for the maker and ${say(cents(g, 'advert'))} for its adverts are too much for ${usd(g.price)}.`,
    wrong: 'I liked that puzzle. The numbers never did.',
    right: 'It was as simple as it looked.',
  },
  'quiet-fox': {
    why: (g) =>
      `The dashboard split the shop’s adverts by sales. Nearly everyone who clicked on one bought a helmet, so a helmet really carries ${say(cents(g, 'brand'))} of them. The bottles and the ropes sold by themselves.`,
    wrong: 'I paid for all those clicks and let the quiet one go.',
    right: 'The helmet was the loud one, not the good one.',
  },
  'second-kettle': {
    why: (g) =>
      `The maker raised the price of the kettle in August. The dashboard still used the cost that was typed in last spring. In September ${an(g)} left nothing, and every new one costs more.`,
    wrong: 'I was reading last spring’s price all autumn.',
    right: 'One old number, and I nearly kept the wrong thing.',
  },
  'blue-ladder': {
    why: (g) =>
      `Nothing was hidden here. One robot in ${Math.round(g.sold / g.back)} comes back, and its adverts cost ${say(cents(g, 'advert'))} a sale. The dashboard had it right.`,
    wrong: 'The numbers were in front of me the whole time.',
    right: 'Good. Then it can be this simple too.',
  },
};

export const WHO: Readonly<Record<string, string>> = {
  maker: 'The maker',
  ship: 'Sea freight',
  delivery: 'Packing and delivery',
  shelf: 'The shelf',
  commission: 'Amazon’s commission',
  advert: 'Its own adverts',
  brand: 'The shop’s adverts',
  rent: 'The workshop rent',
  help: 'Packing help',
  back: 'Parcels that came back',
};
/** The order in which the freight comes aboard, and what is said while it does. */
export const STEPS: readonly {
  readonly id: string;
  readonly title: string;
  readonly line: string;
}[] = [
  { id: 'maker', title: 'First, the maker.', line: 'Whoever made it is paid before anyone else.' },
  {
    id: 'ship',
    title: 'The sea freight.',
    line: 'One bill for the whole container. Each product carries the part it took up.',
  },
  { id: 'delivery', title: 'Packing and delivery.', line: 'Picked, boxed and driven to a door.' },
  {
    id: 'shelf',
    title: 'Its place on the shelf.',
    line: 'A few cents for waiting in the warehouse.',
  },
  {
    id: 'commission',
    title: 'Amazon’s commission.',
    line: '15 cents of every dollar, unless it comes back.',
  },
  {
    id: 'advert',
    title: 'Its own adverts.',
    line: 'Paid so that people would see this one product.',
  },
  {
    id: 'brand',
    title: 'The whole shop’s adverts.',
    line: 'Each product carries the adverts that really sold it.',
  },
  { id: 'rent', title: 'The workshop rent.', line: 'It comes every month, whatever sells.' },
  { id: 'help', title: 'Help with packing.', line: 'The same few cents for every parcel.' },
  {
    id: 'back',
    title: 'And the parcels that came back.',
    line: 'The money goes back, the delivery stays paid, and some goods can’t be sold again.',
  },
];
export const KINDS: Readonly<Record<Kind, string>> = {
  measured: 'Printed on a line for this very sale.',
  shared: 'A real bill for the whole shop, and this is its part.',
  assumed: 'A guess, until the last parcel is back.',
};

/** What one load says when it is touched. */
export function story(g: Goods, p: Part): string {
  const c = say(p.cents);
  switch (p.id) {
    case 'maker':
      return `Whoever makes the ${low(g)} gets ${c} for each one.`;
    case 'ship':
      return `${c} of the freight bill, by the room ${an(g)} takes up.`;
    case 'delivery':
      return `Picking, packing and driving ${an(g)} to a door costs ${c}.`;
    case 'shelf':
      return `Waiting in the warehouse costs ${c} for each one sold.`;
    case 'commission':
      return `Amazon keeps 15% and gives most of it back when something returns. That makes ${c}.`;
    case 'advert':
      return `Adverts that showed only the ${low(g)}: ${c} for each one sold.`;
    case 'brand':
      return `Adverts for the whole shop. The ${low(g)} carries ${c} of them, by what they really sold.`;
    case 'rent':
      return `The workshop costs the same whatever sells. The ${low(g)} carries ${c} of it.`;
    case 'help':
      return `Someone packs every order the same way, for ${c}.`;
    default:
      return `${g.back} of ${g.sold} came back. Spread over all of them, that takes ${c} from each sale.`;
  }
}
