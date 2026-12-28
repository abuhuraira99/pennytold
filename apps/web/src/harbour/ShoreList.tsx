import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { look } from './look.ts';
import { onShore, Shore, type Tide } from './shore.ts';
import { Water, type Afloat } from './Water.tsx';

export interface Column<T> {
  readonly key: string;
  readonly label: string;
  /** Pixels. The column named `grows` takes what is left over. */
  readonly width: number;
  readonly grows?: boolean;
  readonly right?: boolean;
  readonly cell: (row: T) => ComponentChildren;
  /** Left out when the list is narrower than this many pixels. */
  readonly from?: number;
}
interface Props<T> {
  readonly rows: readonly T[];
  readonly id: (row: T) => string;
  readonly name: (row: T) => string;
  readonly note?: (row: T) => ComponentChildren;
  readonly tide: (row: T) => Tide | null;
  readonly columns: readonly Column<T>[];
  readonly selected: string | null;
  readonly onSelect: (id: string) => void;
  readonly onOpen: (id: string) => void;
  readonly label: string;
  /** Changes when the order or the filter changed, so that the shore flows and starts at the top. */
  readonly order: string;
  readonly empty: ComponentChildren;
  readonly reach?: number;
}
/** Width of the column with the names. Also written down in look.css. */
const NAME = 212;
const NONE: readonly Afloat[] = [];
const TICKS = [-1000, -200, 0, 200, 1000];

/**
 * A long list of products with one waterline running down all of them. Only the rows in view exist.
 * Arrow keys, Page up and down, Home and End move; Enter opens.
 */
export function ShoreList<T>(p: Props<T>): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const sea = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const mapSea = useRef<HTMLCanvasElement>(null);
  const shore = useRef<Shore | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [top, setTop] = useState(0);
  const narrow = size.w < 640;
  const row = narrow ? 60 : 46;
  const at = p.rows.findIndex((r) => p.id(r) === p.selected);
  const columns = narrow
    ? p.columns.slice(0, 1)
    : p.columns.filter((c) => !c.from || size.w >= c.from);
  // The water gets the room that the name and the columns leave.
  const taken = NAME + 36 + columns.reduce((a, c) => a + c.width + 14, 0) + 14;
  const seaWidth = narrow ? 104 : Math.max(170, Math.min(400, size.w - taken));
  const total = p.rows.length * row;
  const tides = useMemo(() => p.rows.map(p.tide), [p.rows]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const lastOrder = useRef('');
  useLayoutEffect(() => {
    if (!sea.current || size.w === 0) return;
    shore.current ??= new Shore(sea.current, p.reach);
    const s = shore.current;
    s.repaint();
    s.size(seaWidth);
    const moved = lastOrder.current !== p.order;
    s.set(
      tides,
      Math.floor((box.current?.scrollTop ?? 0) / row),
      moved && lastOrder.current !== '',
    );
    // Coming back from a product, the list opens where that product is.
    if (moved && box.current)
      box.current.scrollTop =
        lastOrder.current === '' && at > 0 ? Math.max(0, at * row - size.h / 2) : 0;
    lastOrder.current = p.order;
    if (map.current && mapSea.current)
      s.overview(mapSea.current, map.current.clientWidth, map.current.clientHeight);
  }, [tides, seaWidth, size.w, size.h, p.order, look.value]);

  // The water is painted after every render, and again while it is still flowing.
  useLayoutEffect(() => {
    let frame = 0;
    const paint = () => {
      const flowing = shore.current?.paint(box.current?.scrollTop ?? 0, size.h, row, at);
      frame = flowing ? requestAnimationFrame(paint) : 0;
    };
    paint();
    return () => cancelAnimationFrame(frame);
  });

  const waiting = useRef(0);
  const scrolled = () => {
    if (!waiting.current)
      waiting.current = requestAnimationFrame(() => {
        waiting.current = 0;
        setTop(box.current?.scrollTop ?? 0);
      });
  };
  useEffect(() => () => cancelAnimationFrame(waiting.current), []);

  const go = (i: number) => {
    const to = Math.max(0, Math.min(p.rows.length - 1, i));
    const r = p.rows[to];
    const el = box.current;
    if (!r || !el) return;
    if (to * row < el.scrollTop) el.scrollTop = to * row;
    else if ((to + 1) * row > el.scrollTop + size.h) el.scrollTop = (to + 1) * row - size.h;
    p.onSelect(p.id(r));
  };
  const keys = (e: KeyboardEvent) => {
    const page = Math.max(1, Math.floor(size.h / row) - 1);
    const by: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      PageDown: at + page,
      PageUp: at - page,
      Home: 0,
      End: p.rows.length - 1,
    };
    const to = by[e.key];
    if (to !== undefined) {
      e.preventDefault();
      go(to);
    } else if (e.key === 'Enter' && p.selected) {
      e.preventDefault();
      p.onOpen(p.selected);
    }
  };
  const drag = (e: PointerEvent) => {
    const m = map.current?.getBoundingClientRect();
    if (m && box.current)
      box.current.scrollTop = ((e.clientY - m.top) / m.height) * total - size.h / 2;
  };
  const first = Math.max(0, Math.floor(top / row) - 3);
  const last = Math.min(p.rows.length, Math.ceil((top + size.h) / row) + 3);
  const mapHeight = map.current?.clientHeight ?? 0;
  // When everything is in sight there is nothing to look over.
  const fits = size.h > 0 && total <= size.h + 1;
  const nothing = p.rows.length === 0;
  const grid = {
    '--sea': `${seaWidth}px`,
    '--cols': columns
      .map((c) => (c.grows ? `minmax(${c.width}px, 1fr)` : `${c.width}px`))
      .join(' '),
    '--row': `${row}px`,
    '--total': `${total}px`,
  };

  return (
    <div
      class={`book sheet${narrow ? ' narrow' : ''}${fits ? ' fits' : ''}${nothing ? ' nothing' : ''}`}
      style={grid}
    >
      <div class="colhead" aria-hidden="true">
        <span>Product</span>
        <span class="scale">
          {TICKS.filter(
            (c) => c === 0 || (seaWidth >= 300 ? true : seaWidth >= 170 && Math.abs(c) !== 200),
          ).map((c) => (
            <i class="num" key={c} style={{ left: `${onShore(seaWidth, c, p.reach)}px` }}>
              {c === 0 ? '0' : `${c < 0 ? '−' : ''}$${Math.abs(c) / 100}`}
            </i>
          ))}
        </span>
        {columns.map((c) => (
          <span key={c.key} class={c.right ? 'right' : ''}>
            {c.label}
          </span>
        ))}
      </div>
      <div class="wrap">
        <canvas class="tide" ref={sea} aria-hidden="true" />
        <div
          class="rows"
          ref={box}
          tabIndex={0}
          role="listbox"
          aria-label={p.label}
          aria-activedescendant={at >= first && at < last ? `row-${at}` : undefined}
          onScroll={scrolled}
          onKeyDown={keys}
        >
          <div class="fill" style={{ height: `${Math.max(total, 1)}px` }}>
            {p.rows.slice(first, last).map((r, k) => {
              const i = first + k;
              const id = p.id(r);
              return (
                <div
                  key={id}
                  id={`row-${i}`}
                  role="option"
                  aria-selected={i === at}
                  class={`row${i === at ? ' on' : ''}`}
                  style={{ transform: `translateY(${i * row}px)` }}
                  onClick={() => (narrow ? (p.onSelect(id), p.onOpen(id)) : p.onSelect(id))}
                  onDblClick={() => p.onOpen(id)}
                >
                  <span class="name">
                    <b>{p.name(r)}</b>
                    {narrow && p.note ? <small>{p.note(r)}</small> : null}
                  </span>
                  <span />
                  {columns.map((c) => (
                    <span key={c.key} class={`c-${c.key}${c.right ? ' right num' : ''}`}>
                      {c.cell(r)}
                    </span>
                  ))}
                </div>
              );
            })}
            {nothing ? (
              <div class="none">
                <Water ships={NONE} water={0.55} from={0} to={1} quay label="An empty quay" />
                {p.empty}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {narrow || fits ? null : (
        <div
          class="map"
          ref={map}
          aria-hidden="true"
          onPointerDown={(e) => {
            map.current?.setPointerCapture(e.pointerId);
            drag(e);
          }}
          onPointerMove={(e) => (e.buttons ? drag(e) : undefined)}
        >
          <canvas ref={mapSea} />
          {total > size.h ? (
            <i
              style={{
                height: `${Math.max(16, (size.h / total) * mapHeight)}px`,
                transform: `translateY(${Math.min((top / total) * mapHeight, mapHeight - 16)}px)`,
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
