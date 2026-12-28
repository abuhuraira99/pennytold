import type { JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Bay } from './bay.ts';
import { Ship, type Load } from './ship.ts';

export interface Afloat {
  readonly id: string;
  /** In cents. */
  readonly price: number;
  readonly loads: readonly Load[];
  /** What is left as a share of the price. */
  readonly share: number;
}
interface Props {
  readonly ships: readonly Afloat[];
  /** The surface, as a share of the height. */
  readonly water: number;
  /** Pixels of water under the surface, for pictures whose height isn't known. Stronger than `water`. */
  readonly depth?: number;
  readonly sun?: readonly [number, number];
  /** Where the ships lie, as a share of the width. */
  readonly from: number;
  readonly to: number;
  readonly scale?: number;
  readonly quay?: boolean;
  readonly label: string;
  readonly onPoint?: (load: string | null) => void;
  readonly onTouch?: (load: string) => void;
  readonly point?: string | null;
}
/** Containers of a price in tiers that look right: wide enough for the freight, never a tower. */
const baysFor = (price: number, unit: number): number =>
  Math.max(4, Math.min(16, Math.ceil(price / unit / 3.4)));
/** Cents in one container. Dear goods get bigger ones, so that a ship never has hundreds. */
const unitFor = (price: number): number =>
  price <= 4500 ? 100 : price <= 9000 ? 200 : price <= 22_000 ? 500 : 2000;

/** The bay as part of a page: draws itself again when its room changes, and only then. */
export function Water(p: Props): JSX.Element {
  const at = useRef<HTMLDivElement>(null);
  const bay = useRef<Bay | null>(null);
  const ships = useRef(new Map<string, { ship: Ship; key: string }>());
  const size = useRef({ w: 0, h: 0 });

  const place = () => {
    const b = bay.current;
    const { w, h } = size.current;
    if (!b || w === 0) return;
    const k = (p.scale ?? 1) * (w < 700 ? 0.62 : Math.min(1.25, Math.max(0.85, w / 1440)));
    const y = p.depth === undefined ? Math.round(h * p.water) : h - p.depth;
    const x1 = w * p.from;
    const x2 = w * p.to;
    b.draw({
      width: w,
      height: h,
      water: y,
      swell: w < 700 ? 1 : 1.7,
      // On a phone the sun has half gone behind the hill, clear of the words.
      sun: p.sun ?? (w < 700 ? [0.8, 0.93] : [0.66, 0.44]),
      ...(p.quay ? { quay: [x1 - 60, w + 40] as const } : {}),
    });
    ships.current.clear();
    const each = (x2 - x1) / Math.max(1, p.ships.length);
    p.ships.forEach((s, i) => {
      const unit = unitFor(s.price);
      const ship = new Ship({
        bays: baysFor(s.price, unit),
        boxWidth: 27 * k,
        boxHeight: 12 * k,
        scale: 1.12 * k,
        price: s.price,
        unit,
      });
      ship.carry(s.loads).show(true);
      ship.el.classList.add('open');
      b.add(ship, x1 + each * i + (each - ship.length) / 2);
      ship.lie(s.share, true);
      ships.current.set(s.id, { ship, key: keyOf(s) });
    });
  };
  useLayoutEffect(() => {
    const el = at.current;
    if (!el) return;
    const b = new Bay();
    bay.current = b;
    el.append(b.svg);
    const watch = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === size.current.w && h === size.current.h) return;
      size.current = { w, h };
      latest.current();
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      b.stop();
      b.svg.remove();
    };
  }, []);
  const latest = useRef(place);
  latest.current = place;

  useLayoutEffect(() => {
    const known = ships.current;
    // The same ships with other freight keep floating. Other ships are a new picture.
    const same =
      p.ships.length === known.size &&
      p.ships.every((s) => known.get(s.id)?.ship.price === s.price);
    if (!same) {
      place();
      return;
    }
    for (const s of p.ships) {
      const k = known.get(s.id);
      if (!k) continue;
      if (k.key !== keyOf(s)) {
        k.key = keyOf(s);
        k.ship.carry(s.loads).show(true);
      }
      k.ship.lie(s.share);
    }
    bay.current?.wake();
  }, [p.ships]);
  useLayoutEffect(() => {
    for (const { ship } of ships.current.values()) ship.point(p.point ?? null);
  }, [p.point]);

  const over = (e: Event) => {
    const box = (e.target as Element).closest<SVGElement>('.box');
    p.onPoint?.(box?.dataset.load ?? null);
  };
  return (
    <div
      class="water"
      ref={at}
      role="img"
      aria-label={p.label}
      onPointerOver={over}
      onClick={(e) => {
        const load = (e.target as Element).closest<SVGElement>('.box')?.dataset.load;
        if (load) p.onTouch?.(load);
      }}
    />
  );
}
const keyOf = (s: Afloat): string => s.loads.map((l) => `${l.id}${l.cents}`).join();
