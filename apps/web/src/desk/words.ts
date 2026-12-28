import type * as e from '@pennytold/engine';
import { many, say, usd, whole } from '../words.ts';
import type { ProductRow } from './worker.ts';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const monthName = (m: string): string => MONTHS[Number(m.slice(5, 7)) - 1] ?? m;
export const shortMonth = (m: string): string => monthName(m).slice(0, 3);
export const dayName = (d: string): string => `${Number(d.slice(8))} ${monthName(d).slice(0, 3)}`;
export const percent = (x: number, digits = 0): string =>
  `${(x * 100).toFixed(digits).replace(/\.0$/, '')}%`;

export const VERDICT: Readonly<
  Record<e.Verdict, { readonly label: string; readonly group: string }>
> = {
  makes: { label: 'Makes money', group: 'Make money' },
  depends: { label: 'Depends', group: 'Not certain' },
  loses: { label: 'Loses money', group: 'Lose money' },
  cantTell: { label: 'No cost yet', group: 'No cost yet' },
};
export const KIND: Readonly<Record<e.Kind, { readonly label: string; readonly says: string }>> = {
  measured: { label: 'measured', says: 'A line in a file says so, for this product.' },
  shared: {
    label: 'shared',
    says: 'A real bill for several products. How it is split is a choice.',
  },
  assumed: { label: 'assumed', says: 'An estimate. The reason stands beside it.' },
};

/** What the answer hangs on, in one or two words. */
const HANGS: Readonly<Record<string, string>> = {
  toCome: 'returns',
  resold: 'resold returns',
  cost: 'the cost',
};
export const hangsOn = (r: Pick<ProductRow, 'reason' | 'reasonName'>): string =>
  r.reason ? (HANGS[r.reason.id] ?? r.reasonName.toLowerCase()) : '';
/** An open answer still leans one way. The words follow how many fair counts leave money. */
export const lean = (odds: number): string =>
  odds >= 0.85
    ? 'Almost surely earns'
    : odds >= 0.6
      ? 'Probably earns'
      : odds > 0.4
        ? 'Too close to call'
        : odds > 0.15
          ? 'Probably loses'
          : 'Almost surely loses';
/** The best figure and the count of fair ways point in different directions. */
const torn = (r: ProductRow): boolean =>
  r.verdict === 'depends' &&
  r.odds !== null &&
  r.left !== null &&
  r.left.best >= 0 !== r.odds >= 0.5;
export const verdictWords = (r: ProductRow): string =>
  r.units === 0
    ? 'Nothing sold'
    : r.gap && r.left
      ? 'Payout missing'
      : torn(r)
        ? 'Too close to call'
        : r.verdict === 'depends' && r.odds !== null
          ? lean(r.odds)
          : VERDICT[r.verdict].label;

/** The turning point as a sentence. */
export function turnSentence(r: ProductRow, rate: number, now: number | null = null): string {
  const x = r.reason;
  if (!x) return '';
  if (x.id === 'toCome')
    return x.turnsAt !== null
      ? `It turns on returns. If ${percent(x.turnsAt, 1)} of the sales come back, nothing is left. We expect ${percent(rate, 1)}.`
      : 'It turns on how many still come back.';
  if (x.id === 'resold')
    return x.turnsAt !== null && x.turnsAt > 0 && x.turnsAt < 1
      ? `It turns on how many returned ones can be sold again. ${percent(x.turnsAt)} is the point where nothing is left. We count with ${percent(0.5)}.`
      : 'It turns on how many returned ones can be sold again.';
  if (x.id === 'cost') return 'It turns on a cost that somebody guessed.';
  return x.turnsAt !== null && x.turnsAt > 0
    ? `It turns on its part of “${r.reasonName}”. We count with ${now === null ? 'its share' : say(now)} a sale. ${now !== null && now > x.turnsAt ? `Below ${say(x.turnsAt)} it would make money.` : `Above ${say(x.turnsAt)} it would lose money.`}`
    : `It turns on its part of “${r.reasonName}”.`;
}
/** What to find out, so that the answer gets certain. */
export function question(r: ProductRow): string {
  const id = r.reason?.id ?? '';
  if (id === 'resold') return 'How many of the returned ones could be sold again?';
  if (id === 'cost') return 'What did the last delivery really cost?';
  const bill = id.replace('bill:', '');
  if (bill === 'advertsRest')
    return 'Which products were the adverts for the whole shop meant for? A rough split is enough.';
  if (/advert/.test(bill))
    return 'Could you send us the advertising report by product? It shows which products the adverts sold.';
  if (bill === 'freight')
    return 'Could you send us the packing list of the last shipment? It shows how much room each product took.';
  if (bill === 'shelf' || bill === 'oldStock')
    return 'Could you send us the monthly storage report? It shows how much room each product takes at Amazon.';
  return `Which products is the bill “${r.reasonName}” really for?`;
}
/** The same for the person who works with the files. */
export function findOut(r: ProductRow): string {
  const id = r.reason?.id ?? '';
  if (id === 'toCome')
    return 'Time settles this. Most returns are in after six weeks, so look again then.';
  if (id === 'resold')
    return 'Worth finding out: how many of the returned ones could be sold again.';
  if (id === 'cost') return 'Worth finding out: what the last delivery really cost.';
  const bill = id.replace('bill:', '');
  if (bill === 'advertsRest')
    return 'Worth finding out: which products the adverts for the whole shop were meant for. Their campaign pages say it.';
  if (/advert/.test(bill))
    return 'Worth finding out: which products the adverts sold. The advertising report by product says it.';
  if (bill === 'freight')
    return 'Worth finding out: how much room it took in the shipment. The packing list says it.';
  if (bill === 'shelf' || bill === 'oldStock')
    return 'Worth finding out: how much of the storage was its own. The monthly storage report says it.';
  return `Worth finding out: how much of “${r.reasonName}” is really for this product.`;
}
/** The days of a payout that isn't here, as one says it. */
export const gapWords = (list: readonly e.PayoutGap[]): string =>
  list.map((g) => `${dayName(g.from)} to ${dayName(g.to)}`).join(' and ');
export const leanSentence = (odds: number | null): string =>
  odds === null ? '' : `Money is left in ${Math.round(odds * 100)} of 100 fair counts.`;

export const FILE: Readonly<Record<e.Recognised, string>> = {
  settlement: 'Amazon payout',
  shopify: 'Shopify payout',
  ebay: 'eBay payout',
  walmart: 'Walmart payout',
  feePreview: 'Fee Preview',
  inventory: 'Inventory Health',
  costs: 'What goods cost',
  batches: 'Deliveries from the maker',
  ads: 'Adverts by product',
  returns: 'Customer returns',
  lost: 'Lost and damaged stock',
  unknown: 'Not recognised',
};
export const REFUSED: Readonly<Record<string, string>> = {
  noSku: 'no SKU',
  badDay: 'a date that can’t be read',
  badAmount: 'an amount that can’t be read',
  noRate: 'a foreign price without an exchange rate',
  badMonth: 'a month that can’t be read',
};
/** The way from what customers paid to what was left, in the words of a list. */
export const PART: Readonly<Record<string, string>> = {
  sales: 'Paid by customers, without tax',
  refunds: 'Refunds and what they cost',
  commission: 'Commission for Amazon',
  delivery: 'Packing and delivery',
  otherFees: 'Other Amazon fees',
  goods: 'What the goods had cost',
  expected: 'Returns still to come',
};
/** A piece between profit and bank. The words depend on whether it takes from the bank or adds to it. */
export const step = (id: e.Step['id'], cents: number): { label: string; says: string } => {
  const takes = cents > 0;
  switch (id) {
    case 'stock':
      return takes
        ? {
            label: 'Went into stock',
            says: 'Paid for goods this month, more than the sold ones had cost.',
          }
        : {
            label: 'Goods you had paid for before',
            says: 'Sold this month out of earlier deliveries.',
          };
    case 'held':
      return takes
        ? { label: 'Waiting for a payout', says: 'Sold this month and paid out later.' }
        : { label: 'Older sales paid out now', says: 'Sold in the months before.' };
    case 'reserve':
      return takes
        ? {
            label: 'Kept back by Amazon',
            says: 'Money in Amazon’s reserve, or moved to another account.',
          }
        : { label: 'Released by Amazon', says: 'Money from the reserve of earlier payouts.' };
    case 'lateRefunds':
      return {
        label: 'Returns still to come',
        says: 'Already taken off the profit. The money is still in the bank.',
      };
    case 'billsLater':
      return takes
        ? { label: 'Bills of other months', says: 'Paid this month and belonging to another.' }
        : {
            label: 'Bills not paid yet',
            says: 'They belong to this month and are paid at another time.',
          };
    case 'tax':
      return {
        label: 'Tax passing through',
        says: 'Collected for the tax office and never yours.',
      };
    case 'notUnderstood':
      return {
        label: 'Not understood yet',
        says: 'Lines nobody has explained. They are in the bank and in no product.',
      };
    case 'goodsBack':
      return { label: 'Returned goods to sell again', says: 'Worth something, and not money yet.' };
    case 'costMissing':
      return {
        label: 'Products without a cost',
        says: 'Paid out, and left out of the profit until you say what they cost.',
      };
    case 'mismatch':
      return {
        label: 'Paid out and in no line',
        says: 'A payout file whose lines don’t add up to what was paid. “Books” shows which.',
      };
    default:
      return { label: 'Rounding', says: 'Shares of a cent.' };
  }
};
export const PLACE: Readonly<Record<e.Place, string>> = {
  price: 'Price paid by customers',
  extras: 'Shipping and gift wrap',
  discount: 'Discounts you gave',
  refund: 'Refunds',
  tax: 'Tax passing through',
  commission: 'Commission',
  kept: 'Commission kept on refunds',
  delivery: 'Packing and delivery',
  returnsFee: 'Handling of returns',
  shelf: 'Storage',
  oldStock: 'Storage for old stock',
  lowStock: 'Fee for running low',
  inbound: 'Sending stock in',
  adverts: 'Adverts',
  deals: 'Deals and coupons',
  plan: 'Monthly plan',
  removal: 'Taking stock back',
  madeGood: 'Paid back by Amazon',
  held: 'Kept back',
  moved: 'Moved between accounts',
  exchange: 'Exchange',
};
export const ACCOUNT: Readonly<Record<e.Account, string>> = {
  bank: 'Bank',
  clearing: 'Marketplace clearing',
  sales: 'Sales',
  refunds: 'Refunds',
  discounts: 'Discounts',
  commission: 'Commission',
  delivery: 'Packing and delivery',
  storage: 'Storage',
  inbound: 'Sending stock in',
  adverts: 'Adverts',
  deals: 'Deals and coupons',
  plan: 'Monthly plan',
  removal: 'Taking stock back',
  madeGood: 'Paid back by Amazon',
  tax: 'Tax passing through',
  held: 'Kept back',
  transfers: 'Transfers',
  exchange: 'Exchange',
  notUnderstood: 'Not understood yet',
};
export const keyWords: Readonly<Record<e.Key, string>> = {
  sales: 'by sales',
  units: 'by number sold',
  bulk: 'by size of what was sold',
  space: 'by room on the shelf',
  equal: 'the same for each',
};

/** What needs a hand at one client, most urgent first. */
export function needs(s: {
  billsUnknown?: boolean;
  gap?: boolean;
  versusLast?: number | null;
  held?: number;
  left?: { readonly best: number };
  month?: string;
  noCost: number;
  unknown: number;
  looks: number;
  loses: number;
  gaps: number;
}): string[] {
  // A fall of more than a hundred dollars and a quarter of the month before is what the client rings about.
  const by = s.versusLast ?? 0;
  const before = (s.left?.best ?? 0) / 10_000 - by;
  const fell = !s.held && !s.gap && by < -10_000 && -by > Math.abs(before) / 4;
  return [
    ...(fell ? [`left ${whole(-by * 10_000)} less than the month before`] : []),
    ...(s.billsUnknown ? ['nobody has said if there is rent or freight'] : []),
    ...(s.gaps > 0 ? [`${many(s.gaps, 'payout')} missing`] : []),
    ...(s.noCost > 0 ? [`${many(s.noCost, 'product')} without a cost`] : []),
    ...(s.unknown > 0 ? [`${many(s.unknown, 'line')} not understood`] : []),
    ...(s.loses > 0
      ? [`${many(s.loses, 'product')} ${s.loses === 1 ? 'loses' : 'lose'} money`]
      : []),
    ...(s.looks > 0 ? [`${many(s.looks, 'charge')} worth a look`] : []),
  ];
}

/** What is odd about a file, said so that somebody can do something about it. */
export function trouble(t: e.Trouble): string {
  switch (t.what) {
    case 'missingColumns':
      return `It has no column ${t.columns.map((c) => `“${c}”`).join(' or ')}. Its first columns are ${t.found.slice(0, 4).join(', ')}.`;
    case 'badAmount':
      return `Line ${t.row}: “${t.text}” isn’t an amount. The line is left out.`;
    case 'mixedDecimals':
      return `Line ${t.row}: “${t.text}” could mean two amounts, because the file mixes points and commas.`;
    case 'badDate':
      return `Line ${t.row}: “${t.text}” isn’t a date.`;
    case 'shortLine':
      return `Line ${t.row} is cut off. Was the download interrupted?`;
    case 'noTotal':
      return 'The file doesn’t say how much was paid, so there is nothing to compare with.';
    case 'alreadyRead':
      return 'This payout is here already, under another name. It isn’t counted twice.';
    case 'readDifferently':
      return `This payout is here already with ${usd(t.before * 10_000)}, and this file gives ${usd(t.now * 10_000)}. The first one counts.`;
    case 'doubled':
      return `${many(t.lines, 'line')} ${t.lines === 1 ? 'is' : 'are'} in it twice, ${usd(t.amount * 10_000)} together.${t.settles ? ' Without them the payout matches.' : ''}`;
    case 'doesNotMatch':
      return `The lines add up to ${usd(Math.abs(t.by) * 10_000)} ${t.by > 0 ? 'more' : 'less'} than was paid.`;
    case 'gap':
      return `Nothing between ${dayName(t.from)} and ${dayName(t.to)}. Download the payout for those days.`;
    case 'overlap':
      return `Two payouts both cover ${dayName(t.from)} to ${dayName(t.to)}. Look whether one of them is here twice.`;
    case 'replaced':
      return `${many(t.count, 'figure')} differed from an earlier file (${t.example}). The newer one counts.`;
    case 'unreadable':
      return `${t.text}. Nothing of it is counted. Take it out, or download it again.`;
    case 'empty':
      return 'There is nothing in it.';
  }
}
