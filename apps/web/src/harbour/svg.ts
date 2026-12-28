export const NS = 'http://www.w3.org/2000/svg';
export function group(html: string, cls = ''): SVGGElement {
  const g = document.createElementNS(NS, 'g');
  if (cls) g.setAttribute('class', cls);
  g.innerHTML = html;
  return g;
}
export const rep = (n: number, f: (i: number) => string): string =>
  Array.from({ length: n }, (_, i) => f(i)).join('');
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Somebody asked their computer for less movement. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * How far the load line stands out of the water: 1 with nothing aboard, 0 when the line touches,
 * below zero when it is under. The first cents on either side move the ship most, because that is
 * where the question lies, and one cent short never looks like one cent over.
 */
export const lift = (share: number): number =>
  share >= 0 ? 1 - (1 - Math.min(1, share)) ** 4 : Math.max(-0.95, 2.4 * share - 0.16);

let ids = 0;
export const nextId = (): string => `h${++ids}`;

/** Patterns and gradients that every drawing on a page shares. Put once into the page. */
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<filter id="fog" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="1.7"/></filter>
<linearGradient id="gsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g1"/><stop offset="1" class="g2"/></linearGradient>
<linearGradient id="gsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g3"/><stop offset=".4" class="g4"/><stop offset="1" class="g5"/></linearGradient>
<pattern id="cor" width="4" height="40" patternUnits="userSpaceOnUse"><rect x="2.2" y="0" width="1.3" height="40" class="cor"/></pattern>
<pattern id="net" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0L6 6M6 0L0 6" class="net"/></pattern>
</defs></svg>`;
