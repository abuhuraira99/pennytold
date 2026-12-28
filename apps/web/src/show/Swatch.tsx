import type { JSX } from 'preact';
import { boxArt } from '../harbour/ship.ts';
import type { Kind } from './words.ts';

export const Swatch = ({ kind }: { kind: Kind }): JSX.Element => (
  <svg
    class="sw"
    viewBox="-1 -1 28 15"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: boxArt(kind, 26, 13) }}
  />
);
