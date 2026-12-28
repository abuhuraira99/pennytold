import type { ComponentChildren, JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Lens } from './lens.ts';
import { look, setLook } from './look.ts';
import { DEFS } from './svg.ts';

/** The load line, drawn by the lens. Used for the logo and for answers. */
export function Mark(p: {
  size: number;
  share: number;
  low?: number | undefined;
  high?: number | undefined;
  fine?: boolean;
  fog?: boolean;
  label?: string;
}): JSX.Element {
  const at = useRef<HTMLSpanElement>(null);
  const lens = useRef<Lens | null>(null);
  useLayoutEffect(() => {
    const l = new Lens(p.size, { fine: p.fine ?? true });
    lens.current = l;
    at.current?.replaceChildren(l.el);
    l.set(p.share, p.low, p.high, true);
  }, [p.size]);
  useLayoutEffect(() => {
    lens.current?.set(p.share, p.low, p.high);
    lens.current?.el.classList.toggle('fog', p.fog === true);
  }, [p.share, p.low, p.high, p.fog]);
  return (
    <span
      class="mark-at"
      ref={at}
      role={p.label ? 'img' : undefined}
      aria-label={p.label}
      aria-hidden={p.label ? undefined : true}
    />
  );
}

const PAGES = [
  { href: '/', id: 'home', label: 'The shop' },
  { href: '/january/', id: 'january', label: 'January check' },
  { href: '/desk/', id: 'desk', label: 'Your books' },
] as const;

export function Frame(p: {
  page: (typeof PAGES)[number]['id'];
  children: ComponentChildren;
}): JSX.Element {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: DEFS }} />
      <a class="skip" href="#main">
        Skip to the page
      </a>
      <header class="top">
        <a class="brand" href="/" aria-label="Pennytold, first page">
          <Mark size={40} share={0.045} fine={false} />
          <span>Pennytold</span>
        </a>
        <nav class="pills" aria-label="Pages">
          {PAGES.map((x) => (
            <a key={x.id} href={x.href} aria-current={x.id === p.page ? 'page' : undefined}>
              {x.label}
            </a>
          ))}
        </nav>
        <div class="looks" role="group" aria-label="Colours">
          <button
            type="button"
            aria-label="Dusk"
            aria-pressed={look.value === 'dusk'}
            onClick={() => setLook('dusk')}
          >
            <i class="dot dusk" />
            <span>Dusk</span>
          </button>
          <button
            type="button"
            aria-label="Dawn"
            aria-pressed={look.value === 'dawn'}
            onClick={() => setLook('dawn')}
          >
            <i class="dot dawn" />
            <span>Dawn</span>
          </button>
        </div>
      </header>
      <main id="main">{p.children}</main>
    </>
  );
}
