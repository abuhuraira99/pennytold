import type { JSX } from 'preact';
import { month, open, showMonth } from './state.ts';
import { monthName } from './words.ts';

/** Seven months fit in a row. The open one is always among them, and the others are in a list. */
export function nearMonths<T extends { readonly month: string }>(all: readonly T[]): readonly T[] {
  const at = all.findIndex((m) => m.month === month.value);
  const end = at < 0 ? all.length : Math.max(Math.min(all.length, at + 4), Math.min(7, all.length));
  return all.length - at <= 7 ? all.slice(-7) : all.slice(Math.max(0, end - 7), end);
}
export function OtherMonths(): JSX.Element | null {
  const all = open.value?.over.months ?? [];
  if (all.length <= 7) return null;
  return (
    <select
      class="other-months"
      aria-label="Any month"
      value={month.value}
      onChange={(ev) => void showMonth(ev.currentTarget.value)}
    >
      {[...all].reverse().map((x) => (
        <option key={x} value={x}>
          {monthName(x)} {x.slice(0, 4)}
        </option>
      ))}
    </select>
  );
}
export function MonthPick(): JSX.Element | null {
  const months = nearMonths((open.value?.over.months ?? []).map((x) => ({ month: x })));
  if (months.length < 2) return null;
  return (
    <div class="month-row">
      <div class="pills soft months" role="group" aria-label="Month">
        {months.map(({ month: x }) => (
          <button
            key={x}
            type="button"
            aria-pressed={x === month.value}
            onClick={() => void showMonth(x)}
          >
            {monthName(x)}
          </button>
        ))}
      </div>
      <OtherMonths />
    </div>
  );
}
