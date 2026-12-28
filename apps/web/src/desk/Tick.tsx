import type { JSX } from 'preact';

/** A round mark: ticked when something is in order, empty when it isn't checked. */
export const Tick = ({ on }: { on: boolean }): JSX.Element => (
  <svg class={`tick${on ? ' yes' : ''}`} viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="12.5" />
    {on ? <path d="M8.5 14.5l4 4 7.5-8.500" /> : null}
  </svg>
);
