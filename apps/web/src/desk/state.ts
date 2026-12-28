import { computed, signal } from '@preact/signals';
import type * as e from '@pennytold/engine';
import { Vault, WrongPassphrase, type Client, type ClientName } from '../vault.ts';
import { Closed, Room } from './room.ts';
import type { MonthView, Overview, ProductView, Stored, Summary } from './worker.ts';

/** Everything about the open client is in here and is thrown away together. */
export interface Open {
  /** A number for this opening. Every figure on the page carries it (see `view`). */
  readonly visit: number;
  readonly id: string;
  readonly name: string;
  readonly room: Room;
  /** Null while the client only lives in this tab. */
  readonly kept: Client | null;
  readonly stored: Stored;
  readonly over: Overview;
}
export interface Listed {
  readonly id: string;
  readonly name: string;
  readonly kept: boolean;
  readonly summary: Summary | null;
}
interface Loose {
  readonly name: string;
  readonly files: { name: string; bytes: ArrayBuffer }[];
  stored: Stored;
}
export type Tab = 'products' | 'cash' | 'look' | 'letter' | 'books' | 'files';
export const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'products', label: 'Products' },
  { id: 'cash', label: 'Where the money is' },
  { id: 'look', label: 'Worth a look' },
  { id: 'letter', label: 'Letter' },
  { id: 'books', label: 'Books' },
  { id: 'files', label: 'Files and costs' },
];
const EMPTY: Stored = {
  settings: { home: 'USD', bills: [], costs: {}, suppliers: {}, understood: {} },
  decisions: [],
  terms: [],
  snapshots: {},
  paid: {},
  billed: {},
};

const loose = new Map<string, Loose>();
let vault: Vault | null = null;

export const listed = signal<readonly Listed[]>([]);
/** 'none': nothing is kept in this browser. */
export const lock = signal<'none' | 'locked' | 'open'>('none');
export const open = signal<Open | null>(null);
export const busy = signal<string | null>(null);
export const problem = signal<string | null>(null);
export const tab = signal<Tab>('products');
export const month = signal<string>('');
/**
 * Figures arrive from a worker after a while, and by then somebody may have opened another client.
 * So each one carries the number of the visit it was asked for, and is only seen while that very
 * visit is open. No name can stand above the figures of somebody else.
 */
const monthSeen = signal<{ visit: number; view: MonthView } | null>(null);
const productSeen = signal<{ visit: number; product: ProductView | null } | null>(null);
export const view = computed<MonthView | null>(() =>
  monthSeen.value && monthSeen.value.visit === open.value?.visit ? monthSeen.value.view : null,
);
export const sku = signal<string | null>(null);
export const product = computed<ProductView | null>(() =>
  productSeen.value && productSeen.value.visit === open.value?.visit
    ? productSeen.value.product
    : null,
);
/** The product has a page of its own, not only the panel beside the list. */
export const whole = signal(false);
/** Files that share no product with this client. */
export const foreign = signal<{ files: readonly string[]; names: readonly string[] } | null>(null);
export const isSample = signal(false);
/** Nobody has said whether there is rent, help or freight. Then every profit is one before them. */
export const billsUnknown = computed(() => {
  const s = open.value?.stored.settings;
  return s !== undefined && s.bills.length === 0 && !s.noBills;
});
/** What the list is narrowed to. Forgotten with the client. */
export const search = signal('');
export const only = signal<e.Verdict | null>(null);
/** The worker says which month is the best one to begin with. */
export const lastWhole = computed(() => open.value?.over.first ?? '');

const say = (x: unknown): string =>
  x instanceof Error && x.message
    ? x.message
    : 'Something here can’t be read any more. The original files can be added again.';
async function during<T>(what: string, f: () => Promise<T>): Promise<T | undefined> {
  busy.value = what;
  problem.value = null;
  try {
    return await f();
  } catch (x) {
    if (!(x instanceof Closed)) problem.value = say(x);
    return undefined;
  } finally {
    if (busy.value === what) busy.value = null;
  }
}
/** The day on the clock. Whatever a person writes down gets it, never the last day of a file. */
export const today = () => new Date().toLocaleDateString('sv-SE');
const put = (id: string, patch: Partial<Listed> & { name?: string }) => {
  const at = listed.value.findIndex((c) => c.id === id);
  if (at < 0)
    listed.value = [
      ...listed.value,
      { id, name: patch.name ?? '', kept: false, summary: null, ...patch },
    ];
  else listed.value = listed.value.map((c, i) => (i === at ? { ...c, ...patch } : c));
};

/* Opening and leaving */

export async function start(): Promise<void> {
  try {
    lock.value = (await Vault.exists()) ? 'locked' : 'none';
  } catch {
    lock.value = 'none';
  }
}
export async function unlock(passphrase: string): Promise<boolean> {
  const done = await during('Unlocking', async () => {
    try {
      vault = await Vault.open(passphrase);
    } catch (x) {
      if (x instanceof WrongPassphrase)
        throw new Error('That isn’t the passphrase. Nothing was opened.', { cause: x });
      throw x;
    }
    await listKept(vault);
    lock.value = 'open';
    return true;
  });
  return done === true;
}
async function listKept(v: Vault): Promise<void> {
  const all: ClientName[] = await v.clients();
  for (const c of all) {
    // One client after the other, each with its own key. Only its few lines for the morning view.
    const summary = c.damaged
      ? null
      : await v.client(c.id).then(
          async (one) => {
            const s = await one.load<Summary>('summary').catch(() => null);
            void one.close();
            return s;
          },
          () => null,
        );
    if (vault !== v) return;
    put(c.id, { name: c.name, kept: true, summary });
  }
}
/** Other tabs of this browser hear when the clients are locked or one is deleted. */
const others = 'BroadcastChannel' in globalThis ? new BroadcastChannel('pennytold') : null;
type News = { readonly locked: true } | { readonly deleted: string };
const tell = (n: News): void => others?.postMessage(n);
if (others)
  others.onmessage = ({ data }: MessageEvent<News>) => {
    if ('locked' in data) lockUp(false);
    else {
      if (open.value?.id === data.deleted) {
        leave();
        history.replaceState(null, '', location.pathname);
      }
      listed.value = listed.value.filter((c) => c.id !== data.deleted);
    }
  };
export function lockUp(all = true): void {
  if (all) tell({ locked: true });
  if (lock.value !== 'open') return;
  leave();
  vault?.close();
  vault = null;
  listed.value = listed.value.filter((c) => !c.kept);
  lock.value = 'locked';
}
function clearView(): void {
  monthSeen.value = null;
  productSeen.value = null;
  sku.value = null;
  whole.value = false;
  month.value = '';
  foreign.value = null;
  tab.value = 'products';
  search.value = '';
  only.value = null;
  problem.value = null;
}
/** Goes up with every opening and every leaving. Work that began under another number is dropped. */
let visit = 0;
/** A client is only opened again when everything typed into it before is written. */
let closing: Promise<unknown> = Promise.resolve();
/** Ends the hold on the open client. */
let held: (() => void) | null = null;
/** Only one tab at a time has a client open. Null when another one has it. */
const hold = (id: string): Promise<(() => void) | null> =>
  new Promise((ok) => {
    if (!('locks' in navigator)) return ok(() => undefined);
    void navigator.locks.request(`pennytold-${id}`, { ifAvailable: true }, (l) => {
      if (!l) return ok(null);
      return new Promise<void>((free) => ok(free));
    });
  });
/** The worker of a client that is still being opened. */
let arriving: Room | null = null;
const here = (o: Open): Open | null => (open.value?.visit === o.visit ? open.value : null);
export function leave(): void {
  visit++;
  arriving?.close();
  arriving = null;
  const o = open.value;
  if (o) {
    o.room.close();
    const free = held;
    held = null;
    closing = (o.kept?.close() ?? Promise.resolve()).then(() => free?.());
  }
  open.value = null;
  clearView();
}
const copy = (b: ArrayBuffer) => b.slice(0);
/** Two different files may have one name. Here they get two, so that taking one out leaves the other. */
const apart = (name: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(name)) return name;
  const [, stem = name, end = ''] = /^(.*?)(\.[^.]*)?$/.exec(name) ?? [];
  let i = 2;
  while (taken.has(`${stem} (${i})${end}`)) i++;
  return `${stem} (${i})${end}`;
};
async function takeIn(
  files: Iterable<File>,
  taken: Iterable<string>,
): Promise<{ name: string; bytes: ArrayBuffer }[]> {
  // Copied before the first wait: the browser empties the list as soon as the field is cleared.
  const all = [...files];
  const names = new Set(taken);
  const out: { name: string; bytes: ArrayBuffer }[] = [];
  for (const f of all) {
    const name = apart(f.name, names);
    names.add(name);
    out.push({ name, bytes: await f.arrayBuffer() });
  }
  return out;
}

export async function enter(id: string): Promise<void> {
  if (open.value?.id === id) return;
  leave();
  const c = listed.value.find((x) => x.id === id);
  if (!c) return;
  const mine = ++visit;
  const gone = () => visit !== mine;
  await during(`Opening ${c.name}`, async () => {
    const room = new Room();
    arriving = room;
    let kept: Client | null = null;
    let letGo: (() => void) | null = null;
    let warn = '';
    try {
      const own = loose.get(id);
      let stored = own?.stored ?? EMPTY;
      let files: { name: string; bytes: ArrayBuffer }[] = [];
      if (own) files = own.files.map((f) => ({ name: f.name, bytes: copy(f.bytes) }));
      else if (vault) {
        await closing;
        // Two tabs writing to one client would overwrite each other.
        letGo = await hold(id);
        if (!letGo) throw new Error(`${c.name} is open in another tab`);
        kept = await vault.client(id);
        const lost = await kept.missing();
        if (lost.length > 0)
          warn = `${lost.length === 1 ? 'A file' : `${lost.length} files`} of ${c.name} can’t be found any more: ${lost.slice(0, 3).join(', ')}. The figures are without ${lost.length === 1 ? 'it' : 'them'}. Add ${lost.length === 1 ? 'it' : 'them'} again.`;
        stored = { ...EMPTY, ...(await kept.load<Stored>('stored')) };
        for (const f of await kept.files()) {
          if (gone()) throw new Gone();
          files.push({ name: f.name, bytes: (await kept.file(f.id)).buffer });
        }
      }
      if (gone()) throw new Gone();
      const over = await room.ask(
        'open',
        [files, stored],
        files.map((f) => f.bytes),
      );
      if (gone()) throw new Gone();
      arriving = null;
      open.value = { visit: mine, id, name: c.name, room, kept, stored, over };
      held = letGo;
      await showMonth(lastWhole.value);
      void remember();
      if (warn) throw new Error(warn);
    } catch (x) {
      if (open.value?.visit === mine) throw x;
      letGo?.();
      room.close();
      void kept?.close();
      // Somebody opened another client meanwhile. That isn't a problem to tell about.
      if (gone() || x instanceof Gone) return;
      throw x;
    }
  });
}
class Gone extends Error {}
/** Keeps the few lines for the morning view up to date. */
async function remember(): Promise<void> {
  const o = open.value;
  if (!o) return;
  const summary = await o.room.ask('summary', []).catch(() => null);
  if (!summary || !here(o)) return;
  // Only a client that is still in the list. One that was deleted meanwhile stays deleted.
  if (!listed.value.some((c) => c.id === o.id)) return;
  put(o.id, { summary });
  if (o.kept) await o.kept.save('summary', summary);
}

/* New clients and files */

let made = 0;
/** Files for a client nobody has named yet. It lives in this tab until it is kept. */
export async function newClient(name: string, files: Iterable<File>): Promise<void> {
  const list = await takeIn(files, []);
  const id = `tab-${++made}`;
  loose.set(id, { name, files: list, stored: EMPTY });
  put(id, { name, kept: false });
  isSample.value = false;
  await enter(id);
  const o = open.value;
  if (o && o.over.months.length === 0) tab.value = 'files';
}
export async function addFiles(files: Iterable<File>): Promise<void> {
  const o = open.value;
  if (!o) return;
  const list = await takeIn(
    files,
    o.over.reports.map((x) => x.name),
  );
  await during('Reading the files', async () => {
    const there = o.kept ? await o.kept.has(list.map((f) => f.bytes)) : [];
    const own = loose.get(o.id)?.files ?? [];
    const fresh = list.filter((f, i) => !there[i] && !own.some((x) => same(x.bytes, f.bytes)));
    if (fresh.length === 0)
      throw new Error(
        list.length === 1
          ? 'That file is here already. Nothing was counted twice.'
          : 'Those files are here already. Nothing was counted twice.',
      );
    const names = fresh.map((f) => f.name);
    const copies = fresh.map((f) => ({ name: f.name, bytes: copy(f.bytes) }));
    const r = await o.room
      .ask(
        'add',
        [fresh],
        fresh.map((f) => f.bytes),
      )
      .catch((x: unknown) => {
        if (x instanceof Closed)
          throw new Error(
            `The files for ${o.name} weren’t added, because it was left before they were read.`,
          );
        throw x;
      });
    // Only what could be read is kept. A damaged file is named and forgotten again.
    const bad = new Set(
      r.reports.filter((x) => x.troubles.some((q) => q.what === 'unreadable')).map((x) => x.name),
    );
    for (const f of copies) {
      if (bad.has(f.name)) continue;
      if (o.kept) await o.kept.addFile(f.name, new Uint8Array(f.bytes), today());
      else loose.get(o.id)?.files.push(f);
    }
    const now = here(o);
    if (!now) return;
    open.value = { ...now, over: r.overview };
    // A newer sheet corrects what was typed before.
    const priced = new Set(r.reports.flatMap((x) => x.priced));
    const costs = now.stored.settings.costs;
    if (Object.keys(costs).some((s) => priced.has(s)))
      await settle((x) => ({
        costs: Object.fromEntries(Object.entries(x.costs).filter(([s]) => !priced.has(s))),
      }));
    if (!here(o)) return;
    if (r.foreign.length > 0) foreign.value = { files: r.foreign, names };
    await showMonth(r.overview.months.includes(month.value) ? month.value : lastWhole.value);
    void remember();
    const odd = r.reports.filter((x) => x.kind === 'unknown' || x.troubles.length > 0);
    if (odd.length > 0)
      throw new Error(
        `${odd.length === 1 ? `${odd[0]?.name ?? 'A file'} needs a look` : `${odd.length} files need a look`}. “Files and costs” says why.`,
      );
  });
}
const same = (a: ArrayBuffer, b: ArrayBuffer): boolean => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
/** Takes files out again and starts the client afresh without them. */
export async function removeFiles(names: readonly string[]): Promise<void> {
  const o = open.value;
  if (!o) return;
  foreign.value = null;
  if (o.kept) {
    for (const f of await o.kept.files()) if (names.includes(f.name)) await o.kept.removeFile(f.id);
  } else {
    const mine = loose.get(o.id);
    if (mine)
      mine.files.splice(0, mine.files.length, ...mine.files.filter((f) => !names.includes(f.name)));
  }
  if (!here(o)) return;
  const at = { tab: tab.value, id: o.id };
  leave();
  await enter(at.id);
  if (open.value?.id === at.id) tab.value = at.tab;
}

/** Everything a person typed goes through here: kept, counted and shown. */
export async function change(patch: Partial<Stored>): Promise<void> {
  const o = open.value;
  if (!o) return;
  const stored = { ...o.stored, ...patch };
  // At once, so that a second change made while the first is counted doesn't undo it.
  open.value = { ...o, stored };
  const mine = loose.get(o.id);
  if (mine) mine.stored = stored;
  await o.kept?.save('stored', stored);
  await count(o);
}
/** The figures on the page are older than what was typed. */
export const counting = signal(false);
let running: Promise<void> | null = null;
let again = false;
/** Several changes in a row are counted once, with the last of them. */
function count(o: Open): Promise<void> {
  again = true;
  counting.value = true;
  running ??= (async () => {
    try {
      while (again) {
        again = false;
        const now = open.value;
        if (!now) return;
        const over = await now.room.ask('set', [now.stored]).catch(() => null);
        const then = here(now);
        if (again || !over || !then) continue;
        open.value = { ...then, over };
        await showMonth(month.value);
      }
    } finally {
      running = null;
      counting.value = false;
    }
    if (here(o)) void remember();
  })();
  return running;
}
/** The change is worked out from what is there now, and not from what the page showed. */
export const settle = (patch: (now: e.Settings) => Partial<e.Settings>): Promise<void> => {
  const o = open.value;
  if (!o) return Promise.resolve();
  const now = o.stored.settings;
  return change({ settings: { ...now, ...patch(now) } });
};

let keeping = false;
/** Moves the open client from this tab into the vault, and makes the vault when there is none. */
export async function keep(name: string, passphrase: string | null): Promise<boolean> {
  const o = open.value;
  const mine = o ? loose.get(o.id) : undefined;
  // A double click is one wish.
  if (!o || !mine || keeping) return false;
  keeping = true;
  const done = await during('Keeping it safe', async () => {
    if (!vault) {
      if (passphrase === null) throw new Error('A passphrase is needed');
      try {
        vault = await Vault.open(passphrase);
      } catch (x) {
        if (x instanceof WrongPassphrase)
          throw new Error('That isn’t the passphrase of the clients in this browser.', {
            cause: x,
          });
        throw x;
      }
      const others = listed.value.filter((c) => !c.kept).length;
      lock.value = 'open';
      if (others > 0) await listKept(vault);
    }
    const id = await vault.add(name, today());
    const kept = await vault.client(id);
    for (const f of mine.files) await kept.addFile(f.name, new Uint8Array(copy(f.bytes)), today());
    await kept.save('stored', o.stored);
    loose.delete(o.id);
    listed.value = listed.value.filter((c) => c.id !== o.id);
    put(id, { name, kept: true });
    // Left while it was being kept: it is safe, and only not open any more.
    const now = here(o);
    if (!now) {
      void kept.close();
      return true;
    }
    await kept.save('stored', now.stored);
    held = await hold(id);
    open.value = { ...now, id, name, kept };
    await remember();
    // Ask the browser not to clear it when the disk gets full.
    await navigator.storage?.persist?.();
    history.replaceState(null, '', address());
    return true;
  });
  keeping = false;
  return done === true;
}
export async function forget(id: string): Promise<void> {
  leave();
  tell({ deleted: id });
  await during('Deleting', async () => {
    if (loose.has(id)) loose.delete(id);
    else await vault?.forget(id);
    listed.value = listed.value.filter((c) => c.id !== id);
  });
}
/** For somebody who forgot the passphrase. Everything that was kept in this browser goes. */
export async function forgetAll(): Promise<void> {
  tell({ locked: true });
  await during('Deleting', async () => {
    await Vault.wipe();
    lock.value = 'none';
  });
}

/* A sample agency */

const SAMPLE = [
  ['hollow-pine', 'Hollow Pine'],
  ['north-shelf', 'North Shelf'],
  ['quiet-fox', 'Quiet Fox'],
  ['little-harbour', 'Little Harbour'],
  ['copper-lane', 'Copper Lane'],
  ['second-kettle', 'Second Kettle'],
] as const;
/** All six, or one of them for a link such as /desk/?sample=hollow-pine. */
export async function sampleAgency(only?: string): Promise<void> {
  isSample.value = true;
  await during(only ? 'Making an invented client' : 'Making six invented clients', async () => {
    for (const [id, name] of SAMPLE) {
      if (only && only !== id) continue;
      const room = new Room();
      const s = await room.ask('sample', [id]);
      const stored: Stored = { ...EMPTY, settings: s.settings };
      loose.set(id, {
        name,
        files: s.files.map((f) => ({ name: f.name, bytes: copy(f.bytes) })),
        stored,
      });
      await room.ask(
        'open',
        [s.files, stored],
        s.files.map((f) => f.bytes),
      );
      put(id, { name, kept: false, summary: await room.ask('summary', []) });
      room.close();
    }
  });
}

/* Looking around in one client */

export async function showMonth(m: string): Promise<void> {
  const o = open.value;
  if (!o || !m) {
    monthSeen.value = null;
    return;
  }
  month.value = m;
  const v = await o.room.ask('month', [m]).catch(() => null);
  const now = here(o);
  if (!v || !now || month.value !== m) return;
  monthSeen.value = { visit: o.visit, view: v };
  // The next visit is told what changed since this one.
  if (now.kept && now.stored.snapshots[m]?.profit !== v.snapshot.profit) {
    const stored = { ...now.stored, snapshots: { ...now.stored.snapshots, [m]: v.snapshot } };
    open.value = { ...now, stored };
    void now.kept.save('stored', stored);
  }
  if (sku.value) await pick(sku.value, true);
}
export async function pick(s: string | null, again = false): Promise<void> {
  const o = open.value;
  if (!o || (s === sku.value && !again)) return;
  sku.value = s;
  if (!s) {
    productSeen.value = null;
    return;
  }
  const p = await o.room.ask('product', [s, month.value]).catch(() => null);
  if (here(o) && sku.value === s) productSeen.value = { visit: o.visit, product: p };
}

/* The address, so that Back works and a client can be kept in a tab */

export const address = (): string => {
  const o = open.value;
  if (!o) return location.pathname;
  // The SKU stays out of it, because browsers write addresses down.
  const page = tab.value === 'products' && whole.value ? '/one' : '';
  return `#${o.id}/${tab.value}${page}`;
};
export function go(to: { tab?: Tab; sku?: string | null }): void {
  if (to.tab) tab.value = to.tab;
  whole.value = to.sku !== undefined && to.sku !== null;
  if (to.sku) void pick(to.sku);
  history.pushState(null, '', address());
  scrollTo(0, 0);
}
export async function follow(): Promise<void> {
  const [id = '', t = 'products', s] = location.hash.slice(1).split('/');
  if (!id || !listed.value.some((c) => c.id === id)) {
    leave();
    return;
  }
  await enter(id);
  if (open.value?.id !== id) return;
  tab.value = TABS.some((x) => x.id === t) ? (t as Tab) : 'products';
  whole.value = s === 'one' && sku.value !== null;
}
export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
