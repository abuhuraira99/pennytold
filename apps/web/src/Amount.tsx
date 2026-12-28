import { typed } from '@pennytold/engine';
import type { JSX } from 'preact';
import { usd } from './words.ts';

/** What was understood, said as soon as it could be something else than what was meant. */
export function heard(text: string): string {
  if (text.trim() === '') return '';
  const n = typed(text);
  if (n === null) return 'This can’t be read as an amount. Write it like 1,234.56.';
  return /[,\s]|\.\d{3}/.test(text.trim()) ? `Read as ${usd(Math.round(n * 100) * 10_000)}.` : '';
}
/** Typed dollars in whole cents, or null when it isn't an amount. */
export const typedCents = (text: string): number | null => {
  const n = typed(text);
  return n === null ? null : Math.round(n * 100);
};

/** The one box for money. Every screen reads it in the same way. */
export function Amount(p: {
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onChange?: () => void;
  readonly placeholder?: string;
  readonly 'aria-label'?: string;
}): JSX.Element {
  const { text, onText, ...rest } = p;
  const said = heard(text);
  return (
    <>
      <span class="box-in">
        <i>$</i>
        <input
          {...rest}
          inputMode="decimal"
          autocomplete="off"
          value={text}
          aria-invalid={text.trim() !== '' && typedCents(text) === null}
          onInput={(ev) => onText(ev.currentTarget.value)}
        />
      </span>
      {said ? (
        <small class="heard" role="status">
          {said}
        </small>
      ) : null}
    </>
  );
}
