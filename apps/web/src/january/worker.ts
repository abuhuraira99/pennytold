/**
 * The January check runs here, so that a file with 20,000 products never freezes the page. The
 * worker has no network code, and the page's security policy lets nothing out.
 */
import { usFees, type Micros } from '@pennytold/fees';
import * as e from '@pennytold/engine';

/** One line of the list, small enough to send 20,000 of them. */
export interface Row {
  readonly i: number;
  readonly id: string;
  readonly asin: string;
  readonly name: string;
  readonly category: string;
  readonly price: Micros | null;
  readonly before: Micros | null;
  readonly today: Micros | null;
  readonly after: Micros | null;
  readonly change: Micros | null;
  readonly changeFromToday: Micros | null;
  readonly units: number | null;
  readonly perMonth: Micros | null;
  readonly pile: e.Pile;
  readonly missing: readonly e.Missing[];
  readonly amazon: e.Checked['amazon'];
  readonly thickness: number | null;
  readonly box: {
    readonly saves: Micros;
    readonly what: e.BoxChange['what'];
    readonly from: number;
    readonly to: number;
  } | null;
}
export type Ask =
  | {
      readonly type: 'files';
      readonly files: readonly { readonly name: string; readonly bytes: ArrayBuffer }[];
    }
  | { readonly type: 'remove'; readonly name: string }
  | { readonly type: 'defaults'; readonly ads: number | null; readonly returnRate: number | null }
  | { readonly type: 'cost'; readonly id: string; readonly cost: Micros | null }
  | { readonly type: 'one'; readonly item: e.CheckItem }
  | { readonly type: 'open'; readonly id: string }
  | { readonly type: 'try'; readonly id: string; readonly price: Micros }
  | { readonly type: 'sheet' }
  | { readonly type: 'costSheet' }
  | { readonly type: 'start'; readonly today: string };
export type Tell =
  | {
      readonly type: 'read';
      readonly files: readonly Omit<e.ReadFile, 'fees' | 'stock' | 'costs'>[];
      readonly strangers: readonly string[];
      readonly unsureCategory: number;
    }
  | {
      readonly type: 'rows';
      readonly rows: readonly Row[];
      readonly done: number;
      readonly of: number;
      readonly round: number;
    }
  | { readonly type: 'tally'; readonly tally: e.Tally; readonly round: number }
  | { readonly type: 'product'; readonly checked: e.Checked }
  | {
      readonly type: 'tried';
      readonly id: string;
      readonly price: Micros;
      readonly sale: e.Sale | null;
    }
  | { readonly type: 'file'; readonly name: string; readonly text: string }
  | { readonly type: 'failed'; readonly name: string; readonly why: string };

const say = (t: Tell) => postMessage(t);
let today = '2026-12-28';
let files: e.ReadFile[] = [];
let items: e.CheckItem[] = [];
let list: e.Checked[] = [];
const typed = new Map<string, Micros | null>();
let hand: e.CheckItem[] = [];
let defaults: { ads: number | null; returnRate: number | null } = { ads: null, returnRate: null };
let round = 0;

const row = (c: e.Checked, i: number): Row => {
  const sides = c.item.parcel ? [...c.item.parcel.sides].sort((a, b) => a - b) : null;
  const box = c.boxes[0];
  return {
    i,
    id: c.item.id,
    asin: c.item.asin ?? '',
    name: c.item.name,
    category: c.item.category,
    price: c.item.price,
    before: c.before?.left ?? null,
    today: c.today?.left ?? null,
    after: c.after?.left ?? null,
    change: c.change,
    changeFromToday: c.changeFromToday,
    units: c.item.unitsPerMonth,
    perMonth: c.perMonth,
    pile: c.pile,
    missing: c.missing,
    amazon: c.amazon,
    thickness: sides?.[0] ?? null,
    box: box ? { saves: box.saves, what: box.what, from: box.from, to: box.to } : null,
  };
};

const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
async function work(): Promise<void> {
  const mine = ++round;
  const read = files.filter((f) => f.kind !== 'unknown');
  const share = defaults.ads;
  const got = e.gather(usFees, read, today, { returnRate: defaults.returnRate });
  items = [...hand, ...got.items].map((i) => ({
    ...i,
    // Ads can be given as a share of the price for everything that has no own figure.
    ads:
      i.ads ??
      (share !== null && i.price !== null ? Math.round((i.price * share) / 10_000) * 10_000 : null),
    cost: typed.has(i.id) ? (typed.get(i.id) ?? null) : i.cost,
  }));
  say({
    type: 'read',
    files: files.map(
      ({ name, rows, notes, kind, ...x }) =>
        ({ name, rows, notes, kind, ...('headers' in x ? { headers: x.headers } : {}) }) as never,
    ),
    strangers: got.strangers,
    unsureCategory: got.unsureCategory,
  });
  const moments = e.MOMENTS_2027(today);
  list = [];
  let batch: Row[] = [];
  let since = performance.now();
  for (let i = 0; i < items.length; i++) {
    const c = e.check(usFees, items[i] as e.CheckItem, moments);
    list.push(c);
    batch.push(row(c, i));
    if (performance.now() - since > 60) {
      say({ type: 'rows', rows: batch, done: i + 1, of: items.length, round: mine });
      batch = [];
      await pause();
      // A newer question makes this answer worthless.
      if (mine !== round) return;
      since = performance.now();
    }
  }
  say({ type: 'rows', rows: batch, done: items.length, of: items.length, round: mine });
  say({ type: 'tally', tally: e.tally(list), round: mine });
}
const find = (id: string) => items.findIndex((i) => i.id === id);

onmessage = async ({ data: m }: MessageEvent<Ask>) => {
  switch (m.type) {
    case 'start':
      today = m.today;
      return;
    case 'files':
      for (const f of m.files) {
        try {
          const read = await e.readSellerFile(f.name, new Uint8Array(f.bytes));
          files = [...files.filter((x) => x.name !== f.name), read];
        } catch (error) {
          say({
            type: 'failed',
            name: f.name,
            why: error instanceof Error ? error.message : 'It could not be read',
          });
        }
      }
      return work();
    case 'remove':
      files = files.filter((f) => f.name !== m.name);
      return work();
    case 'defaults':
      defaults = { ads: m.ads, returnRate: m.returnRate };
      return work();
    case 'one':
      hand = [m.item, ...hand.filter((x) => x.id !== m.item.id)];
      return work();
    case 'cost': {
      typed.set(m.id, m.cost);
      const i = find(m.id);
      const item = items[i];
      if (!item) return;
      items[i] = { ...item, cost: m.cost };
      const c = e.check(usFees, items[i], e.MOMENTS_2027(today));
      list[i] = c;
      say({ type: 'rows', rows: [row(c, i)], done: items.length, of: items.length, round });
      say({ type: 'tally', tally: e.tally(list), round });
      say({ type: 'product', checked: c });
      return;
    }
    case 'open': {
      const c = list[find(m.id)];
      if (c) say({ type: 'product', checked: c });
      return;
    }
    case 'try': {
      const item = items[find(m.id)];
      if (item)
        say({
          type: 'tried',
          id: m.id,
          price: m.price,
          sale: e.sale(usFees, item, e.MOMENTS_2027(today).after, { price: m.price }),
        });
      return;
    }
    case 'sheet':
      say({ type: 'file', name: 'january-check.csv', text: e.checkSheet(list) });
      return;
    case 'costSheet':
      say({ type: 'file', name: 'product-costs.csv', text: e.costSheet(items) });
  }
};
