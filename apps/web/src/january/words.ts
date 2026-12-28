import type * as e from '@pennytold/engine';
import { many, say, short, usd } from '../words.ts';
import { isPast, type FileInfo, type Pile } from './state.ts';

export const PILE: Record<Pile, { label: string; says: string }> = {
  nowLosing: {
    label: isPast ? 'Now under' : 'Goes under',
    says: 'They made money at last year’s normal fees and lose it at the new ones.',
  },
  alreadyLosing: {
    label: 'Under already',
    says: 'They made nothing at last year’s normal fees either.',
  },
  thinner: {
    label: 'Thinner',
    says: 'They still make money, but noticeably less than at last year’s normal fees.',
  },
  fine: { label: 'Fine', says: 'They keep at least nine tenths of what they kept.' },
  cantTell: {
    label: 'No cost yet',
    says: 'Nobody has said what they cost, so nobody can say what is left.',
  },
};
const SIDE: Record<e.BoxChange['what'], string> = {
  shortest: 'thick',
  median: 'wide',
  longest: 'long',
  weight: '',
};

/** "Your box is 0.76 in thick. At 0.75 in it costs 21 cents less to ship." */
export function boxSentence(b: e.BoxChange): string {
  if (b.what === 'weight')
    return `It weighs ${short(b.from)} oz packed. At ${short(b.to)} oz it costs ${say(b.saves)} less to ship.`;
  return `Your box is ${short(b.from)} in ${SIDE[b.what]}. At ${short(b.to)} in it costs ${say(b.saves)} less to ship.`;
}
export function closeSentence(c: NonNullable<e.Checked['close']>): string {
  if (c.what === 'weight')
    return `It weighs ${short(c.at)} oz. With 2% more on Amazon’s scale it would cost ${say(c.costs)} more to ship.`;
  return `The box is ${short(c.at)} in ${SIDE[c.what]}. If Amazon measures a sixteenth of an inch more, shipping costs ${say(c.costs)} more.`;
}
export function noteSentence(n: e.Note): string {
  const shown = n.examples.slice(0, 3).join(', ');
  const c = n.count;
  switch (n.what) {
    case 'otherStore':
      return `${many(c, 'line')} of other countries left out: ${shown}. Only the US fees are built in.`;
    case 'otherCurrency':
      return `${many(c, 'line')} in another currency left out: ${shown}.`;
    case 'noSku':
      return `${many(c, 'line')} without a SKU left out.`;
    case 'noSize':
      return `${many(c, 'product')} without a size or weight: ${shown}. Their fee can’t be worked out.`;
    case 'badNumber':
      return `${many(c, 'amount')} couldn’t be read: ${shown}.`;
    case 'twice':
      return `${many(c, 'SKU')} came twice: ${shown}. The first line counts.`;
    case 'costOfZero':
      return `${many(c, 'product')} cost nothing according to the sheet: ${shown}. Is that right?`;
    case 'shortLine':
      return `${many(c, 'line')} are cut short: ${shown}. The file may be damaged.`;
  }
}
export const KIND: Record<FileInfo['kind'], string> = {
  feePreview: 'Fee Preview',
  inventory: 'Inventory Health',
  costs: 'Costs',
  unknown: 'Not recognised',
};

/** The answer in a sentence, for the top of the page and for the page that is shared. */
export function headline(t: e.Tally, past: boolean): string {
  const n = t.piles.nowLosing;
  const known = t.count - t.piles.cantTell;
  // Without a single cost, "none" would be true and still a lie.
  if (known === 0) return 'What do your products cost?';
  if (n === 0 && t.piles.cantTell > 0)
    return `${known === 1 ? 'The one product' : `None of the ${known.toLocaleString('en-US')} products`} with a cost ${known === 1 ? 'doesn’t go' : 'goes'} under.`;
  if (n === 0)
    return past
      ? 'The new fees pushed none of your products under.'
      : 'The new fees put none of your products under.';
  return past
    ? `The new fees pushed ${many(n, 'product')} under.`
    : `The new fees put ${many(n, 'product')} under.`;
}
/** Three rates are in play before 15 January, and a figure means nothing without the one it is compared with. */
export function compared(t: e.Tally, past: boolean): string {
  const n = t.piles.nowLosing;
  const u = t.underToday;
  return `${
    past
      ? ''
      : `Until 14 January the holiday rate is on top${u > 0 ? `, so ${u === n ? (n === 1 ? 'it is' : 'they all are') : `${u} of the ${n} ${u === 1 ? 'is' : 'are'}`} under already` : ''}.`
  }`;
}
export const signed = (m: number): string => (m > 0 ? `+${usd(m)}` : usd(m));
