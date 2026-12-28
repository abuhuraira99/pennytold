import type { Segment, Ship } from './ship.ts';
import { calm, clamp, group, NS, rep } from './svg.ts';

export interface View {
  readonly width: number;
  readonly height: number;
  /** Height of the surface, from the top. */
  readonly water: number;
  /** From and to, along the width. No quay when left out. */
  readonly quay?: readonly [number, number];
  readonly quayHeight?: number;
  readonly sun?: readonly [number, number];
  readonly swell?: number;
}

/** A rail crane on the quay. x = 0 is where its hook hangs. */
function craneArt(h: number): string {
  const b = -h * 0.42;
  const p = -h * 0.5;
  const jib = (t: number, o: number): [number, number] => [
    b + -b * t,
    p + (-h - p) * t + o * (1 - t * 0.75),
  ];
  const f = (v: number) => v.toFixed(1);
  let lattice = '';
  for (let i = 0; i <= 9; i++) {
    const [x, y] = jib(i / 9, i % 2 ? 6 : -6);
    lattice += `${i ? 'L' : 'M'}${f(x)} ${f(y)}`;
  }
  const [ax, ay] = jib(0, -6);
  const [bx, by] = jib(0, 6);
  return `<path d="M${f(b - 17)} -4L${f(b - 7)} ${f(p + 16)}M${f(b + 17)} -4L${f(b + 7)} ${f(p + 16)}M${f(b - 13)} ${f(-h * 0.17)}H${f(b + 13)}M${f(b - 13)} ${f(-h * 0.17)}L${f(b + 8)} ${f(p + 18)}" class="cr" stroke-width="3"/>
  <path d="M${f(ax)} ${f(ay)}L0 ${f(-h - 1.5)}M${f(bx)} ${f(by)}L0 ${f(-h + 1.5)}${lattice}" class="cr" stroke-width="1.7"/>
  <path d="M${f(b - 5)} ${f(p - 6)}L${f(b - 9)} ${f(-h * 0.93)}L0 ${f(-h)}M${f(b - 9)} ${f(-h * 0.93)}L${f(b - 26)} ${f(p - 2)}" class="cr" stroke-width="1.5"/>
  <rect x="${f(b - 30)}" y="${f(p - 6)}" width="40" height="19" rx="6" class="crf"/><rect x="${f(b - 30)}" y="${f(p + 2)}" width="13" height="11" rx="4" class="crd"/><rect x="${f(b + 2)}" y="${f(p + 1)}" width="12" height="14" rx="4" class="crd"/><rect x="${f(b + 5.5)}" y="${f(p + 4)}" width="6.5" height="6" rx="2" class="wall"/>
  <circle cx="0" cy="${f(-h)}" r="3.4" class="crd"/><rect x="${f(b - 25)}" y="-6" width="16" height="7" rx="3.5" class="crd"/><rect x="${f(b + 9)}" y="-6" width="16" height="7" rx="3.5" class="crd"/>`;
}

interface Lift {
  readonly boxes: Segment[];
  duration: number;
  landed?: ((s: Segment) => void) | undefined;
  el?: SVGGElement;
}
/** Its hook swings with the weight that hangs on it. */
export class Crane {
  readonly el: SVGGElement;
  readonly rope: SVGGElement;
  private readonly cable: SVGPathElement;
  private readonly spreader: SVGGElement;
  private readonly home: number;
  private x: number;
  private goal: number;
  private speed = 0;
  private swing = 0;
  private swinging = 0;
  private length = 34;
  private reach = 34;
  private lifts: Lift[] = [];
  private began = 0;
  private readonly bay: Bay;
  private readonly ship: Ship;
  private readonly height: number;

  constructor(bay: Bay, ship: Ship, height: number) {
    this.bay = bay;
    this.ship = ship;
    this.height = height;
    this.el = group(craneArt(height), 'crane');
    this.rope = group(
      `<path d="M-4 0V10M4 0V10" class="cable"/><g class="sp"><rect x="-10" y="-3" width="20" height="4" rx="2" class="crd"/></g>`,
      'rope',
    );
    this.cable = this.rope.querySelector('path') as SVGPathElement;
    this.spreader = this.rope.querySelector('.sp') as SVGGElement;
    this.home = ship.x + ship.aft + ship.bays * ship.boxWidth * 0.62;
    this.x = this.goal = this.home;
  }
  /** Brings one load aboard, up to four containers in a lift. */
  load(boxes: readonly Segment[], landed?: (s: Segment) => void): void {
    const lifts: Lift[] = [];
    for (const b of boxes) {
      const l = lifts[lifts.length - 1];
      if (l && l.boxes.length < 4 && l.boxes[0]?.tier === b.tier) l.boxes.push(b);
      else lifts.push({ boxes: [b], duration: 0, landed });
    }
    const duration = clamp(1500 / Math.max(1, lifts.length), 270, 560);
    for (const l of lifts) l.duration = duration;
    this.cancel();
    this.lifts = lifts;
    this.began = 0;
  }
  get busy(): boolean {
    return this.lifts.length > 0;
  }
  cancel(): void {
    for (const l of this.lifts) l.el?.remove();
    this.lifts = [];
    this.goal = this.home;
    this.reach = 34;
  }
  step(now: number, dt: number): void {
    const { ship, bay } = this;
    const top = bay.surface - bay.quayHeight - this.height;
    const l = this.lifts[0];
    let hung: { l: Lift; v: number; y: number; tx: number } | null = null;
    const first = l?.boxes[0];
    const last = l?.boxes[l.boxes.length - 1];
    if (l && first && last) {
      const w = ship.boxX(last) + (last.cents / ship.unit) * ship.boxWidth - ship.boxX(first);
      const tx = ship.x + ship.boxX(first) + w / 2;
      const ty = ship.y - ship.loadLine - ship.up + ship.swell + ship.tierY(first.tier);
      this.began ||= now;
      const p = (now - this.began) / l.duration;
      this.goal = tx;
      this.reach = 30;
      if (p > 0.24) {
        if (!l.el) {
          l.el = group(
            l.boxes
              .map(
                (b) =>
                  `<g transform="translate(${(ship.boxX(b) - ship.boxX(first) - w / 2).toFixed(1)} 0)">${b.el.innerHTML}</g>`,
              )
              .join(''),
            'box on',
          );
          bay.air.append(l.el);
        }
        const q = Math.min(1, (p - 0.24) / 0.76);
        const v = q * q * (3 - 2 * q);
        hung = { l, v, y: top + 34 + (ty - top - 34) * v, tx };
        this.reach = hung.y - top - 3;
      }
      if (p >= 1) {
        l.el?.remove();
        this.lifts.shift();
        this.began = 0;
        hung = null;
        const mass = l.boxes.reduce((a, b) => a + b.cents, 0) / ship.price;
        ship.speed -= 95 * mass * ship.scale + 9;
        ship.turning += ((tx - ship.x) / ship.length - 0.5) * 60 * mass;
        for (const b of l.boxes) {
          b.el.classList.add('on');
          l.landed?.(b);
        }
      }
    } else {
      this.goal = this.home;
      this.reach = 34;
    }
    const pull = (this.goal - this.x) * 130 - this.speed * 20;
    this.speed += pull * dt;
    this.x += this.speed * dt;
    this.length += (this.reach - this.length) * Math.min(1, dt * 30);
    const r = Math.max(40, this.length);
    this.swinging +=
      (-(900 / r) * Math.sin(this.swing) - 1.5 * this.swinging - (pull / r) * 0.16) * dt;
    this.swing = clamp(this.swing + this.swinging * dt, -0.32, 0.32);
    const angle = (-this.swing * 180) / Math.PI;
    this.el.setAttribute(
      'transform',
      `translate(${this.x.toFixed(1)} ${bay.home - bay.quayHeight})`,
    );
    this.rope.setAttribute(
      'transform',
      `translate(${this.x.toFixed(1)} ${top}) rotate(${angle.toFixed(2)})`,
    );
    this.cable.setAttribute('d', `M-4 0V${this.length.toFixed(1)}M4 0V${this.length.toFixed(1)}`);
    this.spreader.setAttribute('transform', `translate(0 ${this.length.toFixed(1)})`);
    if (hung?.l.el) {
      const x = this.x + Math.sin(this.swing) * this.length;
      hung.l.el.setAttribute(
        'transform',
        `translate(${(x + (hung.tx - x) * hung.v ** 3).toFixed(1)} ${hung.y.toFixed(1)}) rotate(${(-this.swing * 40 * (1 - hung.v)).toFixed(1)})`,
      );
    }
  }
}

/** Sky, far coast, quay, ships, and one surface that everything lies in. */
export class Bay {
  readonly svg: SVGSVGElement;
  ships: Ship[] = [];
  private cranes: Crane[] = [];
  /** Where the surface is now, and where it rests. */
  surface = 0;
  home = 0;
  quayHeight = 0;
  air!: SVGGElement;
  private width = 0;
  private height = 0;
  private swell = 1.6;
  /** Rises above its resting height, in pixels. The fee change is a tide. */
  private tide = 0;
  private tideGoal = 0;
  private frame = 0;
  private last = 0;
  private fleet!: SVGGElement;
  private cranesAt!: SVGGElement;
  private back!: SVGPathElement;
  private front!: SVGPathElement;
  private skin!: SVGPathElement;
  private settled = false;
  private started = false;

  constructor(svg?: SVGSVGElement) {
    this.svg = svg ?? document.createElementNS(NS, 'svg');
    this.svg.classList.add('stage');
  }
  draw(v: View): this {
    const { width: W, height: H, water: y } = v;
    this.width = W;
    this.height = H;
    this.home = y;
    this.surface = y - this.tide;
    this.quayHeight = v.quay ? (v.quayHeight ?? 15) : 0;
    this.swell = v.swell ?? 1.6;
    this.ships = [];
    this.cranes = [];
    const sun = v.sun ?? [0.8, 0.5];
    const m = W < 900 ? 0.55 : 1;
    const s = this.svg;
    s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    s.setAttribute('width', String(W));
    s.setAttribute('height', String(H));
    // Ship-to-shore cranes of the big terminal across the bay, one with its boom up.
    const terminal = (x: number, k: number, up: boolean) =>
      `<g transform="translate(${x} ${y - 5}) scale(${k})"><path d="M-9 0V-30M9 0V-30M-9-30H9M-9-14L9-30M-24-30H${up ? 9 : 44}M0-30V-45M0-45L${up ? 9 : 40}-31M0-45L-22-31${up ? 'M9-30L30-62M0-45L28-58' : ''}" class="far" stroke-width="2.2"/></g>`;
    const quay = v.quay;
    s.innerHTML = `<rect width="${W}" height="${y + 110}" fill="url(#gsky)"/><circle cx="${W * sun[0]}" cy="${y * sun[1]}" r="${46 * (m + 0.15)}" class="sun"/>
      <path d="M${W * 0.52} ${y * 0.3}h${W * 0.16}M${W * 0.57} ${y * 0.335}h${W * 0.2}M${W * 0.84} ${y * 0.52}h${W * 0.12}M${W * 0.8} ${y * 0.55}h${W * 0.1}" class="cloud" stroke-width="${7 * m}"/>
      <path d="M0 ${y}V${y - 16 * m}C${W * 0.1} ${y - 26 * m} ${W * 0.2} ${y - 50 * m} ${W * 0.33} ${y - 46 * m}S${W * 0.52} ${y - 18 * m} ${W * 0.64} ${y - 20 * m}S${W * 0.88} ${y - 64 * m} ${W} ${y - 58 * m}V${y + 30}H0z" class="hill"/>
      ${terminal(W * 0.655, 1.05 * m, false)}${terminal(W * 0.7, 1.05 * m, true)}${terminal(W * 0.745, 1.05 * m, false)}<path d="M${W * 0.6} ${y - 7}H${W * 0.82}" class="far" stroke-width="5"/>
      ${
        quay
          ? `<rect x="${quay[0]}" y="${y - this.quayHeight}" width="${quay[1] - quay[0]}" height="60" rx="9" class="q1"/><rect x="${quay[0]}" y="${y - this.quayHeight}" width="${quay[1] - quay[0]}" height="6" rx="3" class="q2"/>${rep(Math.floor((quay[1] - quay[0]) / 70), (i) => `<path d="M${quay[0] + 34 + i * 70} ${y - this.quayHeight}v-5m-4 0h8" class="boll" stroke-width="3"/>`)}`
          : ''
      }
      <g class="cranes"></g><path class="back"/>
      <g>${rep(W > 700 ? 9 : 4, (i) => `<path d="M${((i * 0.618 + 0.09) % 1) * W} ${y + 26 + ((i * 53) % Math.max(20, H - y - 60))}h${40 + ((i * 37) % 90)}" class="gl" stroke-width="2" opacity="${0.1 + (i % 3) * 0.05}"/>`)}</g>
      <g class="fleet"></g><path class="front"/><path class="skin"/><g class="air"></g>`;
    const get = (c: string) => s.querySelector(c) as SVGGElement & SVGPathElement;
    this.fleet = get('.fleet');
    this.cranesAt = get('.cranes');
    this.air = get('.air');
    this.back = get('.back');
    this.front = get('.front');
    this.skin = get('.skin');
    this.wake();
    return this;
  }
  add(ship: Ship, x: number): Ship {
    ship.x = x;
    ship.y = this.surface;
    ship.swell = 0;
    this.fleet.append(ship.el);
    this.ships.push(ship);
    ship.place();
    return ship;
  }
  remove(ship: Ship): void {
    ship.el.remove();
    this.ships = this.ships.filter((s) => s !== ship);
  }
  crane(ship: Ship, height: number): Crane {
    const c = new Crane(this, ship, height);
    this.cranesAt.append(c.el);
    this.air.before(c.rope);
    this.cranes.push(c);
    return c;
  }
  rise(pixels: number, now = false): void {
    this.tideGoal = pixels;
    if (now || calm()) this.tide = pixels;
    this.wake();
  }
  wake(): void {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }
  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  /** One picture of the sea at rest, for a page that is sent as a file. */
  still(): void {
    this.stop();
    this.started = true;
    for (const s of this.ships) {
      s.up = s.goal;
      s.angle = s.trim;
      s.y = this.surface;
      s.swell = 0;
      s.place();
    }
    this.paint(1);
  }
  private sea(x: number, t: number): number {
    return (
      this.swell *
      (Math.sin(x * 0.011 + t * 0.8) +
        0.5 * Math.sin(x * 0.027 - t * 1.1) +
        0.25 * Math.sin(x * 0.061 + t * 1.7))
    );
  }
  private readonly step = (now: number): void => {
    this.frame = 0;
    if (!this.svg.isConnected) return;
    const quiet = calm();
    // Only the swell is moving: a slow sea needs fewer pictures than freight does.
    const resting =
      this.cranes.length === 0 &&
      Math.abs(this.tideGoal - this.tide) < 0.05 &&
      this.ships.every((s) => Math.abs(s.speed) < 0.6 && Math.abs(s.goal - s.up) < 0.1);
    if (resting && !quiet && this.settled && now - this.last < 40) {
      this.frame = requestAnimationFrame(this.step);
      return;
    }
    this.settled = resting;
    const dt = Math.min(0.034, (now - this.last) / 1000 || 0.016);
    const t = quiet ? 1 : now / 1000;
    this.last = now;
    this.tide += (this.tideGoal - this.tide) * (quiet ? 1 : 1 - Math.exp(-dt * 2.6));
    this.surface = this.home - this.tide;
    for (const s of this.ships) {
      s.y = this.surface;
      if (quiet) {
        s.up = s.goal;
        s.angle = s.trim;
      } else {
        const n = dt > 0.02 ? 2 : 1;
        for (let i = 0; i < n; i++) s.float(dt / n);
      }
      const a = this.sea(s.x + s.length * 0.15, t);
      const b = this.sea(s.x + s.length * 0.85, t);
      s.swell = ((a + b) / 2) * 0.7;
      s.place(quiet ? 0 : ((b - a) / s.length) * 34);
    }
    for (const c of this.cranes) c.step(now, quiet ? 0 : dt);
    this.paint(t);
    // The first picture stands still until the page is ready to be used.
    if (!this.started) {
      this.started = true;
      const go = () => {
        if (!this.frame) this.wake();
      };
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
      else setTimeout(go, 400);
      return;
    }
    this.frame = requestAnimationFrame(this.step);
  };
  private paint(t: number): void {
    const st = this.width < 700 ? 13 : 20;
    const points: string[] = [];
    for (let x = -st; x <= this.width + st; x += st) {
      let d = this.sea(x, t);
      for (const s of this.ships) {
        const v = clamp(s.speed, -40, 40) * 0.09;
        // A ship that settles pushes a little wave away on both sides.
        if (Math.abs(v) > 0.05)
          d +=
            v *
            (Math.exp(-(((x - s.x) / 34) ** 2)) + Math.exp(-(((x - s.x - s.length) / 34) ** 2)));
      }
      points.push(`${x} ${(this.surface + d).toFixed(2)}`);
    }
    const line = `M${points.join('L')}`;
    this.skin.setAttribute('d', line);
    const body = `${line}V${this.height + 20}H${-st}z`;
    this.front.setAttribute('d', body);
    this.back.setAttribute('d', body);
  }
}
