import { computed, effect, signal } from '@preact/signals';
import type * as e from '@pennytold/engine';
import type { Micros } from '@pennytold/fees';
import type { Ask, Row, Tell } from './worker.ts';

const pad = (n: number) => String(n).padStart(2, '0');
/** The visitor's own day. The engine never asks for it by itself. */
export const today = (() => {
  const asked = new URLSearchParams(location.search).get('day');
  if (asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)) return asked;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();
export const CHANGE = '2027-01-15';
export const isPast = today >= CHANGE;

export type Pile = e.Pile;
export type Sort = 'first' | 'month' | 'left' | 'change' | 'box' | 'name';
export type FileInfo = Extract<Tell, { type: 'read' }>['files'][number] & {
  readonly headers?: readonly string[];
};

export const rows = signal<readonly Row[]>([]);
export const files = signal<readonly FileInfo[]>([]);
export const strangers = signal<readonly string[]>([]);
export const failed = signal<{ name: string; why: string } | null>(null);
export const progress = signal<{ done: number; of: number } | null>(null);
export const tally = signal<e.Tally | null>(null);
export const pile = signal<Pile | null>(null);
export const sort = signal<{ by: Sort; up: boolean }>({ by: 'first', up: true });
export const search = signal('');
export const selected = signal<string | null>(null);
export const opened = signal<e.Checked | null>(null);
export const tried = signal<{ price: Micros; sale: e.Sale | null } | null>(null);
export const ads = signal<number | null>(null);
export const returns = signal<number | null>(null);
export const isSample = signal(false);
/** What is printed on a page for somebody else. */
export const client = signal('');

let worker: Worker | null = null;
let round = 0;
let collected: Row[] = [];
const ask = (m: Ask, move: Transferable[] = []) => {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Tell>) => hear(data);
    worker.postMessage({ type: 'start', today } satisfies Ask);
  }
  worker.postMessage(m, move);
};

function hear(m: Tell): void {
  switch (m.type) {
    case 'read':
      files.value = m.files as readonly FileInfo[];
      strangers.value = m.strangers;
      return;
    case 'rows':
      if (m.round !== round) {
        round = m.round;
        collected = [];
      }
      for (const r of m.rows) collected[r.i] = r;
      progress.value = m.done < m.of ? { done: m.done, of: m.of } : null;
      // A long list is shown when it is whole. Until then the counter runs.
      if (m.done === m.of) {
        rows.value = [...collected];
        if (selected.value && !collected.some((r) => r.id === selected.value))
          selected.value = null;
        if (!selected.value) {
          const first = view.value[0];
          if (first) select(first.id);
        } else ask({ type: 'open', id: selected.value });
      }
      return;
    case 'tally':
      tally.value = m.tally;
      return;
    case 'product':
      if (m.checked.item.id === selected.value) opened.value = m.checked;
      return;
    case 'tried':
      if (m.id === selected.value && tried.value && tried.value.price === m.price)
        tried.value = { price: m.price, sale: m.sale };
      return;
    case 'file':
      download(m.name, m.text, 'text/csv');
      return;
    case 'failed':
      failed.value = { name: m.name, why: m.why };
  }
}

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function drop(list: Iterable<File>): Promise<void> {
  failed.value = null;
  isSample.value = false;
  const all = await Promise.all(
    [...list].map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })),
  );
  if (all.length > 0) send(all);
}
function send(all: { name: string; bytes: ArrayBuffer }[]): void {
  progress.value = { done: 0, of: 0 };
  ask(
    { type: 'files', files: all },
    all.map((f) => f.bytes),
  );
}
/** An invented shop with 400 products, in Amazon's own file layouts. */
export async function sample(): Promise<void> {
  failed.value = null;
  progress.value = { done: 0, of: 0 };
  const w = await import('@pennytold/worlds');
  const lines = w.catalogue('look', 400);
  const text = new TextEncoder();
  const file = (name: string, t: string) => ({ name, bytes: text.encode(t).buffer });
  isSample.value = true;
  send([
    file('fee-preview.txt', w.feePreviewFile(lines, today)),
    file('inventory-health.csv', w.inventoryFile(lines, today)),
    file('product-costs.csv', w.costFile(lines)),
  ]);
}
export function clear(): void {
  worker?.terminate();
  worker = null;
  round = 0;
  collected = [];
  rows.value = [];
  files.value = [];
  strangers.value = [];
  tally.value = null;
  progress.value = null;
  selected.value = null;
  opened.value = null;
  pile.value = null;
  search.value = '';
  isSample.value = false;
  failed.value = null;
  // The next shop doesn't inherit the name or the guesses of this one.
  client.value = '';
  ads.value = null;
  returns.value = null;
}
export const removeFile = (name: string) =>
  files.value.length <= 1 ? clear() : ask({ type: 'remove', name });
export function setDefaults(a: number | null, r: number | null): void {
  ads.value = a;
  returns.value = r;
  ask({ type: 'defaults', ads: a, returnRate: r });
}
export function select(id: string): void {
  if (selected.value === id && opened.value) return;
  selected.value = id;
  tried.value = null;
  ask({ type: 'open', id });
}
export function setCost(id: string, cost: Micros | null): void {
  ask({ type: 'cost', id, cost });
}
export function tryPrice(price: Micros): void {
  if (!selected.value) return;
  tried.value = { price, sale: tried.value?.sale ?? null };
  ask({ type: 'try', id: selected.value, price });
}
export const sheet = () => ask({ type: 'sheet' });
export const costSheet = () => ask({ type: 'costSheet' });

const URGENT: Record<Pile, number> = {
  nowLosing: 0,
  thinner: 1,
  alreadyLosing: 2,
  fine: 3,
  cantTell: 4,
};
const by: Record<Sort, (r: Row) => number | string | null> = {
  // What went under comes first, then by the money it costs in a month.
  first: (r) => URGENT[r.pile] * 1e12 + (r.perMonth ?? r.change ?? 0),
  month: (r) => r.perMonth ?? r.change,
  left: (r) => r.after,
  change: (r) => r.change,
  // The nearest smaller size first: the least to change for what it saves.
  box: (r) => (r.box ? (r.box.from - r.box.to) / r.box.from : null),
  name: (r) => r.name.toLowerCase(),
};
export const view = computed<readonly Row[]>(() => {
  const q = search.value.trim().toLowerCase();
  const p = pile.value;
  const { by: key, up } = sort.value;
  const f = by[key];
  return rows.value
    .filter(
      (r) =>
        (p === null || r.pile === p) &&
        (q === '' || `${r.name} ${r.id} ${r.asin}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => {
      const x = f(a);
      const y = f(b);
      if (x === null || y === null)
        return Number(x === null) - Number(y === null) || (a.id < b.id ? -1 : 1);
      return (x < y ? -1 : x > y ? 1 : 0) * (up ? 1 : -1) || (a.id < b.id ? -1 : 1);
    });
});

/**
 * Whoever searches or filters sees the first hit in the panel. A product that leaves its pile because
 * somebody just typed its cost stays there, with the answer.
 */
let looked = '';
effect(() => {
  const now = `${pile.value ?? ''}|${search.value}`;
  if (now === looked) return;
  looked = now;
  const list = view.peek();
  if (rows.peek().length === 0 || list.some((r) => r.id === selected.peek())) return;
  const first = list[0];
  if (first) select(first.id);
  else {
    selected.value = null;
    opened.value = null;
  }
});
