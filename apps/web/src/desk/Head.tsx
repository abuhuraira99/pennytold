import type { ComponentChildren, JSX } from 'preact';
import { Water, type Afloat } from '../harbour/Water.tsx';

const NONE: readonly Afloat[] = [];
/** The top of a page: words on the sky and still water under them, which the first sheet lies in. */
export const Head = (p: { children: ComponentChildren }): JSX.Element => (
  <header class="page-head">
    <Water
      ships={NONE}
      water={0.6}
      depth={104}
      from={0}
      to={1}
      sun={[0.74, 0.62]}
      label="Calm water"
    />
    {p.children}
  </header>
);
