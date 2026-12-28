/**
 * Reads the open fee files into one book. A new year is a new file: when two tables of the same
 * kind cover a day, the one that started later is used, so old files never have to be changed.
 */
import us2026 from '../data/us/2026.json' with { type: 'json' };
import us2027 from '../data/us/2027.json' with { type: 'json' };

export type Row = Readonly<Record<string, unknown>>;
export interface Table {
  readonly kind: string;
  readonly title: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly source: string;
  readonly rows: readonly Row[];
  readonly product?: string;
  readonly group?: string;
  readonly season?: string;
  readonly [key: string]: unknown;
}
export interface FeeFile {
  readonly marketplace: string;
  readonly currency: string;
  readonly readOn: string;
  readonly tables: readonly Table[];
}

/** A day as printed in the files: 2027-01-15. Text in this form sorts by date. */
export type Day = string;

export interface FeeBook {
  readonly marketplace: string;
  readonly currency: string;
  /** The day the newest file was read from Amazon's pages. */
  readonly readOn: Day;
  /** The table of a kind that applies on a day, or null when none does. */
  find(kind: string, day: Day, filter?: Readonly<Record<string, string>>): Table | null;
  /** Every table of a kind, oldest first. */
  all(kind: string): readonly Table[];
}

export function feeBook(files: readonly FeeFile[]): FeeBook {
  const first = files[0];
  if (!first) throw new Error('A fee book needs at least one file');
  for (const f of files)
    if (f.marketplace !== first.marketplace || f.currency !== first.currency)
      throw new Error(`${f.marketplace} and ${first.marketplace} can't share one fee book`);
  const kinds = new Map<string, Table[]>();
  for (const t of files.flatMap((f) => f.tables)) {
    const list = kinds.get(t.kind) ?? [];
    list.push(t);
    kinds.set(t.kind, list);
  }
  for (const list of kinds.values())
    list.sort((a, b) => ((a.from ?? '') < (b.from ?? '') ? -1 : 1));
  const cache = new Map<string, Table | null>();
  return {
    marketplace: first.marketplace,
    currency: first.currency,
    readOn:
      files
        .map((f) => f.readOn)
        .sort()
        .at(-1) ?? first.readOn,
    all: (kind) => kinds.get(kind) ?? [],
    find(kind, day, filter = {}) {
      let key = `${kind}|${day}`;
      for (const k in filter) key += `|${filter[k]}`;
      const known = cache.get(key);
      if (known !== undefined) return known;
      let hit: Table | null = null;
      for (const t of kinds.get(kind) ?? []) {
        if ((t.from !== null && day < t.from) || (t.to !== null && day > t.to)) continue;
        if (Object.entries(filter).every(([k, v]) => t[k] === v)) hit = t;
      }
      if (cache.size > 5000) cache.clear();
      cache.set(key, hit);
      return hit;
    },
  };
}

export const usFees: FeeBook = feeBook([us2026, us2027] as unknown as FeeFile[]);
