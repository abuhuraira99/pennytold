import type * as e from '@pennytold/engine';
import { many, say, short, usd } from '../words.ts';
import type { FileInfo, Pile } from './state.ts';

export const PILE: Record<Pile, { label: string; says: string }> = {
  nowLosing: {
    label: 'Now under',
    says: 'They made money last spring and lose it from 15 January.',
  },
  alreadyLosing: { label: 'Under already', says: 'They lost money before the new fees too.' },
  thinner: { label: 'Thinner', says: 'They still make money, but noticeably less.' },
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
  if (n === 0)
    return past
      ? 'The new fees pushed none of your products under.'
      : 'None of your products goes under on 15 January.';
  return past
    ? `The new fees pushed ${many(n, 'product')} under.`
    : `${many(n, 'product')} ${n === 1 ? 'goes' : 'go'} under on 15 January.`;
}
export const signed = (m: number): string => (m > 0 ? `+${usd(m)}` : usd(m));
