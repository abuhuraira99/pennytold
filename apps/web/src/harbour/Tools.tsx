import type { JSX } from 'preact';

interface Choice<T extends string> {
  readonly id: T;
  readonly label: string;
}
/** One pill that opens to all orders, with a small round button that turns the order round. */
export function Order<T extends string>(p: {
  options: readonly Choice<T>[];
  value: T;
  up: boolean;
  onPick: (v: T, up: boolean) => void;
}): JSX.Element {
  return (
    <div class="order">
      <label class="choose">
        <span class="unseen">Order</span>
        <select value={p.value} onChange={(e) => p.onPick(e.currentTarget.value as T, true)}>
          {p.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6.5l4 4 4-4" />
        </svg>
      </label>
      <button
        type="button"
        class={`turn${p.up ? '' : ' down'}`}
        aria-label="Turn the order round"
        aria-pressed={!p.up}
        onClick={() => p.onPick(p.value, !p.up)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5 13V3M2.5 5.5L5 3l2.500 2.500M11 3v10M8.500 10.500L11 13l2.500-2.500" />
        </svg>
      </button>
    </div>
  );
}
/** The filter: pills where there is room, one pill that opens where there isn't. */
export function Narrow<T extends string>(p: {
  options: readonly (Choice<T> & { readonly count: number; readonly says?: string })[];
  value: T | null;
  all: number;
  onPick: (v: T | null) => void;
}): JSX.Element {
  const n = (x: number) => x.toLocaleString('en-US');
  return (
    <>
      <div class="pills groups" role="group" aria-label="Show only">
        <button type="button" aria-pressed={p.value === null} onClick={() => p.onPick(null)}>
          All <b class="num">{n(p.all)}</b>
        </button>
        {p.options.map((o) => (
          <button
            key={o.id}
            type="button"
            title={o.says}
            aria-pressed={p.value === o.id}
            onClick={() => p.onPick(o.id)}
          >
            {o.label} <b class="num">{n(o.count)}</b>
          </button>
        ))}
      </div>
      <label class="choose groups-small">
        <span class="unseen">Show only</span>
        <select
          value={p.value ?? ''}
          onChange={(e) => p.onPick((e.currentTarget.value || null) as T | null)}
        >
          <option value="">All {n(p.all)}</option>
          {p.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label} {n(o.count)}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6.5l4 4 4-4" />
        </svg>
      </label>
    </>
  );
}
export function Find(p: { value: string; onInput: (v: string) => void }): JSX.Element {
  return (
    <label class="find">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5" />
      </svg>
      <input
        type="search"
        placeholder="Name, SKU or ASIN"
        aria-label="Find a product"
        value={p.value}
        onInput={(e) => p.onInput(e.currentTarget.value)}
      />
    </label>
  );
}
