import { computed, signal } from '@preact/signals';
import type * as e from '@pennytold/engine';
import { Vault, WrongPassphrase, type Client, type ClientName } from '../vault.ts';
import { Room } from './room.ts';
import type { MonthView, Overview, ProductView, Stored, Summary } from './worker.ts';

/** Everything about the open client is in here and is thrown away together. */
export interface Open {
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
export const view = signal<MonthView | null>(null);
export const sku = signal<string | null>(null);
export const product = signal<ProductView | null>(null);
/** The product has a page of its own, not only the panel beside the list. */
export const whole = signal(false);
/** Files that share no product with this client. */
export const foreign = signal<{ files: readonly string[]; names: readonly string[] } | null>(null);
export const isSample = signal(false);
/** The worker says which month is the best one to begin with. */
export const lastWhole = computed(() => open.value?.over.first ?? '');

const say = (x: unknown): string => (x instanceof Error ? x.message : 'Something went wrong');
async function during<T>(what: string, f: () => Promise<T>): Promise<T | undefined> {
  busy.value = what;
  problem.value = null;
  try {
    return await f();
  } catch (x) {
    problem.value = say(x);
    return undefined;
  } finally {
    busy.value = null;
  }
}
const today = () => new Date().toLocaleDateString('sv-SE');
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
    lock.value = 'open';
    await listKept(vault);
    return true;
  });
  return done === true;
}
async function listKept(v: Vault): Promise<void> {
  const all: ClientName[] = await v.clients();
  for (const c of all) {
    // One client after the other, each with its own key. Only its few lines for the morning view.
    const one = await v.client(c.id);
    const summary = await one.load<Summary>('summary').catch(() => null);
    one.close();
    put(c.id, { name: c.name, kept: true, summary });
  }
}
export function lockUp(): void {
  leave();
  vault?.close();
  vault = null;
  listed.value = listed.value.filter((c) => !c.kept);
  lock.value = 'locked';
}
function clearView(): void {
  view.value = null;
  product.value = null;
  sku.value = null;
  whole.value = false;
  month.value = '';
  foreign.value = null;
  tab.value = 'products';
}
export function leave(): void {
  const o = open.value;
  if (o) {
    o.room.close();
    o.kept?.close();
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
  await during(`Opening ${c.name}`, async () => {
    const room = new Room();
    try {
      const mine = loose.get(id);
      let kept: Client | null = null;
      let stored = mine?.stored ?? EMPTY;
      let files: { name: string; bytes: ArrayBuffer }[] = [];
      if (mine) files = mine.files.map((f) => ({ name: f.name, bytes: copy(f.bytes) }));
      else if (vault) {
        kept = await vault.client(id);
        stored = { ...EMPTY, ...(await kept.load<Stored>('stored')) };
        for (const f of await kept.files())
          files.push({ name: f.name, bytes: (await kept.file(f.id)).buffer });
      }
      const over = await room.ask(
        'open',
        [files, stored],
        files.map((f) => f.bytes),
      );
      open.value = { id, name: c.name, room, kept, stored, over };
      await showMonth(lastWhole.value);
      void remember();
    } catch (x) {
      room.close();
      throw x;
    }
  });
}
/** Keeps the few lines for the morning view up to date. */
async function remember(): Promise<void> {
  const o = open.value;
  if (!o) return;
  const summary = await o.room.ask('summary', []);
  if (open.value?.id !== o.id) return;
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
    const fresh: typeof list = [];
    for (const f of list) {
      if (o.kept) {
        const { isNew } = await o.kept.addFile(f.name, new Uint8Array(copy(f.bytes)), today());
        if (isNew) fresh.push(f);
      } else {
        const mine = loose.get(o.id);
        if (mine && !mine.files.some((x) => same(x.bytes, f.bytes))) {
          mine.files.push({ name: f.name, bytes: copy(f.bytes) });
          fresh.push(f);
        }
      }
    }
    if (fresh.length === 0)
      throw new Error(
        list.length === 1
          ? 'That file is here already. Nothing was counted twice.'
          : 'Those files are here already. Nothing was counted twice.',
      );
    const names = fresh.map((f) => f.name);
    const r = await o.room.ask(
      'add',
      [fresh],
      fresh.map((f) => f.bytes),
    );
    if (open.value?.id !== o.id) return;
    open.value = { ...open.value, over: r.overview };
    // A newer sheet corrects what was typed before.
    const priced = new Set(r.reports.flatMap((x) => x.priced));
    const costs = open.value.stored.settings.costs;
    if (Object.keys(costs).some((s) => priced.has(s)))
      await settle({
        costs: Object.fromEntries(Object.entries(costs).filter(([s]) => !priced.has(s))),
      });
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
  const at = { tab: tab.value, id: o.id };
  leave();
  await enter(at.id);
  tab.value = at.tab;
}

/** Everything a person typed goes through here: kept, counted and shown. */
export async function change(patch: Partial<Stored>): Promise<void> {
  const o = open.value;
  if (!o) return;
  const stored = { ...o.stored, ...patch };
  const mine = loose.get(o.id);
  if (mine) mine.stored = stored;
  await o.kept?.save('stored', stored);
  const over = await o.room.ask('set', [stored]);
  if (open.value?.id !== o.id) return;
  open.value = { ...open.value, stored, over };
  await showMonth(month.value);
  void remember();
}
export const settle = (patch: Partial<e.Settings>): Promise<void> => {
  const o = open.value;
  return o ? change({ settings: { ...o.stored.settings, ...patch } }) : Promise.resolve();
};

/** Moves the open client from this tab into the vault, and makes the vault when there is none. */
export async function keep(name: string, passphrase: string | null): Promise<boolean> {
  const o = open.value;
  const mine = o ? loose.get(o.id) : undefined;
  if (!o || !mine) return false;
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
    open.value = { ...o, id, name, kept };
    await remember();
    // Ask the browser not to clear it when the disk gets full.
    await navigator.storage?.persist?.();
    history.replaceState(null, '', address());
    return true;
  });
  return done === true;
}
export async function forget(id: string): Promise<void> {
  if (open.value?.id === id) leave();
  await during('Deleting', async () => {
    if (loose.has(id)) loose.delete(id);
    else await vault?.forget(id);
    listed.value = listed.value.filter((c) => c.id !== id);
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
    view.value = null;
    return;
  }
  month.value = m;
  const v = await o.room.ask('month', [m]);
  if (open.value?.id !== o.id || month.value !== m) return;
  view.value = v;
  // The next visit is told what changed since this one.
  if (o.kept && o.stored.snapshots[m]?.profit !== v.snapshot.profit) {
    const stored = {
      ...open.value.stored,
      snapshots: { ...open.value.stored.snapshots, [m]: v.snapshot },
    };
    open.value = { ...open.value, stored };
    void o.kept.save('stored', stored);
  }
  if (sku.value) await pick(sku.value, true);
}
export async function pick(s: string | null, again = false): Promise<void> {
  const o = open.value;
  if (!o || (s === sku.value && !again)) return;
  sku.value = s;
  if (!s) {
    product.value = null;
    return;
  }
  const p = await o.room.ask('product', [s, month.value]);
  if (open.value?.id === o.id && sku.value === s) product.value = p;
}

/* The address, so that Back works and a client can be kept in a tab */

export const address = (): string => {
  const o = open.value;
  if (!o) return location.pathname;
  const page =
    tab.value === 'products' && whole.value && sku.value ? `/${encodeURIComponent(sku.value)}` : '';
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
  tab.value = TABS.some((x) => x.id === t) ? (t as Tab) : 'products';
  whole.value = s !== undefined;
  if (s) await pick(decodeURIComponent(s));
}
export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
