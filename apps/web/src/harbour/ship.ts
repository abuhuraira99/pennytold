import type { Kind } from '../show/words.ts';
import { calm, group, lift, nextId, rep } from './svg.ts';

/** One load: who gets it, how much, and what is known about it. */
export interface Load {
  readonly id: string;
  readonly cents: number;
  readonly kind: Kind;
}
interface Box {
  readonly load: Load;
  readonly tier: number;
  /** Place in the tier, in container lengths. */
  readonly at: number;
  cents: number;
  el: SVGGElement;
}
export type Segment = Box;

/**
 * Freight is a tape of cents, stowed tier by tier and cut into containers of one unit. Nothing is
 * rounded: a container is as long as its money.
 */
/** Higher than this nobody stacks. What costs more than that sinks the ship without being drawn. */
const HIGHEST = 14;
export function stow(loads: readonly Load[], bays: number, unit: number): Omit<Box, 'el'>[] {
  const tierHolds = bays * unit;
  const out: Omit<Box, 'el'>[] = [];
  let at = 0;
  for (const load of loads) {
    let left = load.cents;
    const first = out.length;
    while (left > 0) {
      const cut = Math.min(left, unit, tierHolds - (at % tierHolds));
      const tier = Math.floor(at / tierHolds);
      if (tier >= HIGHEST) return out;
      const last = out[out.length - 1];
      // A sliver joins the container before it, so that nobody has to touch a hair.
      if (cut < unit * 0.16 && last && out.length > first && last.tier === tier) last.cents += cut;
      else out.push({ load, tier, at: (at % tierHolds) / unit, cents: cut });
      at += cut;
      left -= cut;
    }
  }
  return out;
}

export function boxArt(kind: Kind, w: number, h: number): string {
  const r = Math.min(3, h * 0.2, w / 2.5);
  const a = `width="${w.toFixed(2)}" height="${h}" rx="${r}"`;
  if (kind === 'measured')
    return `<rect ${a} class="b-m"/><rect ${a} fill="url(#cor)"/><path d="M${r} .7H${(w - r).toFixed(2)}" class="b-hi"/>`;
  if (kind === 'shared') return `<rect ${a} class="b-s"/><rect ${a} fill="url(#net)"/>`;
  return `<rect x="-.5" y="-.5" width="${(w + 1).toFixed(2)}" height="${h + 1}" rx="${h * 0.45}" class="b-a"/>`;
}

export interface ShipOptions {
  /** Containers side by side on deck. */
  readonly bays: number;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly scale?: number;
  /** The price in cents. Its slots are what the freight has to fit in. */
  readonly price: number;
  /** Cents in one container. */
  readonly unit?: number;
  readonly covered?: boolean;
}

/** One coaster from the side, bow to the right. y = 0 is the deck. */
export class Ship {
  readonly el: SVGGElement;
  readonly aft: number;
  readonly length: number;
  readonly loadLine: number;
  readonly scale: number;
  readonly bays: number;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly unit: number;
  price: number;
  x = 0;
  y = 0;
  swell = 0;
  up = 0;
  goal = 0;
  speed = 0;
  angle = 0;
  turning = 0;
  trim = 0;
  boxes: Box[] = [];
  private readonly travel: number;
  private readonly slots: SVGGElement;
  private readonly freight: SVGGElement;
  private readonly cover: SVGGElement;

  constructor(o: ShipOptions) {
    const k = (this.scale = o.scale ?? 1);
    this.bays = o.bays;
    this.boxWidth = o.boxWidth;
    this.boxHeight = o.boxHeight;
    this.unit = o.unit ?? 100;
    this.price = o.price;
    const aft = (this.aft = 56 * k);
    const fore = 46 * k;
    const L = (this.length = aft + o.bays * o.boxWidth + fore);
    const D = 47 * k;
    const Y = (this.loadLine = 15 * k);
    this.travel = 27 * k;
    const n = (v: number) => (v * k).toFixed(2);
    const b = (v: number) => (L + v * k).toFixed(2);
    const hull = `M${n(1)} ${n(-5)}H${(aft - 10 * k).toFixed(2)}Q${(aft - 5 * k).toFixed(2)} ${n(-5)} ${(aft - 3 * k).toFixed(2)} 0H${(L - fore + 5 * k).toFixed(2)}Q${(L - fore + 13 * k).toFixed(2)} ${n(-1)} ${(L - fore + 18 * k).toFixed(2)} ${n(-6)}Q${b(-14)} ${n(-9)} ${b(3)} ${n(-13)}Q${b(-5)} ${n(4)} ${b(-10)} ${n(17)}Q${b(-11)} ${n(24)} ${b(-4)} ${n(29)}Q${b(1)} ${n(36)} ${b(-8)} ${n(42)}Q${b(-13)} ${D} ${b(-24)} ${D}H${n(34)}Q${n(20)} ${D} ${n(15)} ${n(35)}Q${n(10)} ${n(27)} ${n(2)} ${n(22)}Q${n(-2)} ${n(8)} ${n(1)} ${n(-5)}z`;
    const id = nextId();
    const mid = aft + o.bays * o.boxWidth * 0.5;
    const rect = (x: number, y: number, w: number, h: number, r: number, cls: string) =>
      `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" class="${cls}"/>`;
    const windows = (x: number, y: number, count: number) =>
      rep(count, (i) => rect(x + i * 5, y, 3, 3.4, 1, 'glass'));
    this.el = group(
      `<g class="house"><path d="M${n(15)} ${n(-52)}V${n(-68)}M${n(11)} ${n(-62)}H${n(19)}M${n(24)} ${n(-52)}V${n(-59)}" class="mast" stroke-width="${n(1.6)}"/>
      ${rect(3, -38, 9, 32, 2.5, 'funnel')}${rect(3, -34, 9, 5, 0, 'drybar')}${rect(9, -19, 38, 16, 3, 'wall')}${rect(11, -32, 33, 15, 3, 'wall w2')}${rect(9, -44, 36, 13, 3.4, 'wall')}${rect(20, -41.5, 25, 5.4, 2, 'glass')}${rect(11, -53, 22, 10, 3, 'wall w2')}
      ${windows(15, -27, 5)}${windows(13, -14, 6)}</g>
      <path d="M${(L - fore + 26 * k).toFixed(2)} ${n(-8)}V${n(-27)}M${(L - fore + 22 * k).toFixed(2)} ${n(-21)}H${(L - fore + 30 * k).toFixed(2)}" class="mast" stroke-width="${n(1.5)}"/>
      <path d="M${(L - fore + 18 * k).toFixed(2)} ${n(-11)}Q${b(-14)} ${n(-14)} ${b(2)} ${n(-18)}M${b(-22)} ${n(-9)}v${n(-4)}M${b(-11)} ${n(-11)}v${n(-4)}" class="rail" stroke-width="${n(1)}"/>
      <g class="slots"></g><g class="freight"></g><g class="cover"></g>
      <clipPath id="${id}"><rect x="-20" y="${Y}" width="${L + 60}" height="${D}"/></clipPath>
      <path d="${hull}" class="hull"/><path d="${hull}" class="under" clip-path="url(#${id})"/>
      <path d="M${(aft - 3 * k).toFixed(2)} ${n(-1.5)}H${(L - fore + 4 * k).toFixed(2)}" class="coam" stroke-width="${n(3)}"/>
      <g class="mark" transform="translate(${mid} ${Y}) scale(${k})"><circle r="5.4" class="mk"/><path d="M-9.5 0H9.5" class="mk"/></g>
      <g>${rep(4, (i) => `<path d="M${(L - 17 * k - i * 0.6 * k).toFixed(2)} ${n(6 + i * 6.2)}h${n(4)}" class="tick" stroke-width="${n(1.3)}"/>`)}</g>
      <rect class="grab" x="0" y="${n(-70)}" width="${L}" height="${70 * k + D}"/>`,
      'ship',
    );
    const part = (c: string) => this.el.querySelector(c) as SVGGElement;
    this.slots = part('.slots');
    this.freight = part('.freight');
    this.cover = part('.cover');
    this.plan(o.price);
    if (o.covered) this.tarpaulin(true);
  }
  boxX(b: Pick<Box, 'at'>): number {
    return this.aft + b.at * this.boxWidth;
  }
  tierY(tier: number): number {
    return -3 * this.scale - (tier + 1) * this.boxHeight;
  }
  /** Empty slots for the whole price. What stays empty is money that is left. */
  plan(price: number): void {
    this.price = price;
    const n = price / this.unit;
    this.slots.innerHTML = rep(Math.ceil(n - 0.001), (i) => {
      const w = Math.min(1, n - i) * this.boxWidth;
      return `<rect x="${(this.aft + (i % this.bays) * this.boxWidth + 0.8).toFixed(1)}" y="${(this.tierY(Math.floor(i / this.bays)) + 0.8).toFixed(1)}" width="${Math.max(1, w - 1.6).toFixed(1)}" height="${(this.boxHeight - 1.6).toFixed(1)}" rx="2.5"/>`;
    });
  }
  tarpaulin(on: boolean): void {
    if (!on) {
      this.cover.innerHTML = '';
      return;
    }
    const { aft, bays, boxWidth: bw, boxHeight: bh, scale: k } = this;
    const n = Math.ceil(this.price / this.unit);
    const part = n % bays;
    const h1 = 3 * k + Math.floor(n / bays) * bh;
    const h2 = h1 + (part ? bh : 0);
    const xm = aft + part * bw;
    const x2 = aft + bays * bw;
    this.cover.innerHTML = `<path d="M${aft - 2} 0V${-h2 + 5}Q${aft - 1} ${-h2 - 1} ${aft + 6} ${-h2 - 1}H${part ? `${xm - 4}Q${xm + 3} ${-h2 - 1} ${xm + 7} ${-h1 - 2}H${x2 - 5}` : x2 - 5}Q${x2 + 2} ${-h1 - 1} ${x2 + 2} ${-h1 + 6}V0z" class="tarp"/>${rep(
      bays - 1,
      (i) => {
        const x = aft + (i + 1) * bw;
        return `<path d="M${x} ${-(i + 1 < part ? h2 : h1) + 1}Q${x - 1.5} ${-h1 / 2} ${x} -1" class="fold"/>`;
      },
    )}<path d="M${aft - 1} -7Q${(aft + x2) / 2} -4 ${x2 + 1} -7" class="lash"/>`;
  }
  carry(loads: readonly Load[]): this {
    this.freight.innerHTML = '';
    this.boxes = stow(loads, this.bays, this.unit).map((s) => {
      const el = group(
        boxArt(
          s.load.kind,
          Math.max(1.5, (s.cents / this.unit) * this.boxWidth - 1),
          this.boxHeight - 1,
        ),
        `box k-${s.load.kind}`,
      );
      el.dataset.load = s.load.id;
      el.style.transform = `translate(${this.boxX(s) + 0.5}px,${this.tierY(s.tier) + 0.5}px)`;
      this.freight.append(el);
      return { ...s, el };
    });
    return this;
  }
  show(ids: ReadonlySet<string> | true): void {
    for (const b of this.boxes) b.el.classList.toggle('on', ids === true || ids.has(b.load.id));
  }
  /** Lights up the containers of one load and dims the others. Null puts everything back. */
  point(id: string | null): void {
    this.el.classList.toggle('pointing', id !== null);
    for (const b of this.boxes) b.el.classList.toggle('lit', b.load.id === id);
  }
  /** Where she should lie. The water does the rest. */
  lie(share: number, now = false): void {
    this.goal = lift(share) * this.travel;
    this.trim = share < 0 ? -0.9 : 0;
    if (now || calm()) {
      this.up = this.goal;
      this.speed = this.turning = 0;
      this.angle = this.trim;
    }
  }
  /** One step of a spring that floats. */
  float(dt: number): void {
    this.speed += ((this.goal - this.up) * 62 - this.speed * 6.2) * dt;
    this.up += this.speed * dt;
    this.turning += ((this.trim - this.angle) * 26 - this.turning * 2.6) * dt;
    this.angle += this.turning * dt;
  }
  place(roll = 0): void {
    this.el.setAttribute(
      'transform',
      `translate(${this.x} ${(this.y - this.loadLine - this.up + this.swell).toFixed(2)}) rotate(${(this.angle + roll).toFixed(3)} ${this.length / 2} ${this.loadLine})`,
    );
  }
}
