import amazon from '../../data/amazon-lines.json' with { type: 'json' };

/** Every place a penny can end up. A line belongs to exactly one of them, or to none yet. */
export const PLACES = [
  'price',
  'extras',
  'discount',
  'refund',
  'tax',
  'commission',
  'kept',
  'delivery',
  'returnsFee',
  'shelf',
  'oldStock',
  'lowStock',
  'inbound',
  'adverts',
  'deals',
  'plan',
  'removal',
  'madeGood',
  'held',
  'moved',
  'exchange',
] as const;
export type Place = (typeof PLACES)[number];

/** Money that changes hands without anyone earning or spending it. It never belongs in a profit. */
export const NOT_PROFIT: ReadonlySet<Place> = new Set(['tax', 'held', 'moved']);

/** "FBA Inbound Placement Service Fee" and "FBAInboundPlacementServiceFee" are one name. */
export const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

interface Rule {
  readonly place: string;
  readonly transaction: string | readonly string[];
  readonly type: string | readonly string[];
  readonly lines: readonly string[];
}
const list = (x: string | readonly string[]): readonly string[] =>
  typeof x === 'string' ? [x] : x;
const sameLine = new Map<
  string,
  { place: Place; transactions: ReadonlySet<string> | null; types: ReadonlySet<string> | null }[]
>();
for (const r of amazon.rules as readonly Rule[]) {
  const transactions = r.transaction === '*' ? null : new Set(list(r.transaction).map(plain));
  const types = r.type === '*' ? null : new Set(list(r.type).map(plain));
  for (const l of r.lines) {
    const k = l === '*' ? '*' : plain(l);
    const found = sameLine.get(k) ?? [];
    found.push({ place: r.place as Place, transactions, types });
    sameLine.set(k, found);
  }
}

/** Where an Amazon line goes. Null when nobody has said, and then it isn't guessed. */
export function placeOf(transaction: string, type: string, line: string): Place | null {
  const t = plain(transaction);
  const a = plain(type);
  // Rules that name the amount type are stronger than rules for any type.
  let loose: Place | null = null;
  for (const rule of [...(sameLine.get(plain(line)) ?? []), ...(sameLine.get('*') ?? [])]) {
    if (rule.transactions && !rule.transactions.has(t)) continue;
    if (rule.types) {
      if (rule.types.has(a)) return rule.place;
    } else loose ??= rule.place;
  }
  return loose;
}
