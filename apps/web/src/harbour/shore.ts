import { calm, clamp } from './svg.ts';

/** Where the water stands beside one product, in cents: hardest count, best estimate, kindest count. */
export type Tide = readonly [low: number, best: number, high: number];

interface Colours {
  side: string;
  dry: string;
  sea1: string;
  sea2: string;
  foam: string;
  ink: string;
  soft: string;
  paper: string;
  act: string;
}
export function colours(): Colours {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    side: v('--tint'),
    dry: v('--dry'),
    sea1: v('--sea1'),
    sea2: v('--sea2'),
    foam: v('--foam'),
    ink: v('--ink'),
    soft: v('--soft'),
    paper: v('--paper'),
    act: v('--act'),
  };
}

/** Where an amount stands on a shore of this width. The marks above a list use the same sum. */
export function onShore(width: number, cents: number, reach = 2750): number {
  const zero = Math.round(width * 0.5);
  const k = (width * 0.5 - 14) / Math.sqrt(reach);
  return zero + clamp(Math.sign(cents) * Math.sqrt(Math.abs(cents)) * k, 6 - zero, zero - 6);
}

/**
 * One side of one long ship, turned upright. The load line runs straight down through all products
 * and the water beside it is one line from row to row. The scale is a square root, so that cents
 * near the line can be told apart and a big gain still fits.
 */
export class Shore {
  private readonly canvas: HTMLCanvasElement;
  private colour: Colours = colours();
  private to: (readonly [number, number, number] | null)[] = [];
  private from: (readonly [number, number, number] | null)[] | null = null;
  /** Which rows run off the scale, and to which side. */
  private over: number[] = [];
  private started = 0;
  private width = 0;
  private zero = 0;
  private k = 1;
  readonly reach: number;

  /** `reach`: the largest amount, in cents, that the scale has to show. */
  constructor(canvas: HTMLCanvasElement, reach = 2750) {
    this.canvas = canvas;
    this.reach = reach;
  }
  repaint(): void {
    this.colour = colours();
  }
  size(width: number): void {
    this.width = width;
    this.zero = Math.round(width * 0.5);
    this.k = (width * 0.5 - 14) / Math.sqrt(this.reach);
  }
  x(cents: number): number {
    return this.zero + this.off(cents);
  }
  private off(cents: number): number {
    return clamp(
      Math.sign(cents) * Math.sqrt(Math.abs(cents)) * this.k,
      -(this.zero - 6),
      this.zero - 6,
    );
  }
  /** New products or another order. The shore flows from the old line to the new one. */
  set(list: readonly (Tide | null)[], firstSeen = 0, flow = true): void {
    const old = this.to;
    this.over = list.map((t) =>
      t && Math.sqrt(Math.abs(t[1])) * this.k > this.zero - 6 ? Math.sign(t[1]) : 0,
    );
    this.to = list.map((t) =>
      t ? ([this.off(t[0]), this.off(t[1]), this.off(t[2])] as const) : null,
    );
    if (flow && old.length > 0 && !calm()) {
      this.from = this.to.map((t, i) => old[i + firstSeen] ?? t);
      this.started = performance.now();
    } else this.from = null;
  }
  /** Paints what is in view. True while the water is still moving. */
  paint(top: number, height: number, row: number, selected: number): boolean {
    const c = this.canvas;
    const d = Math.min(2, devicePixelRatio || 1);
    const w = this.width;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(height * d)) {
      c.width = Math.round(w * d);
      c.height = Math.round(height * d);
      c.style.width = `${w}px`;
      c.style.height = `${height}px`;
    }
    const g = c.getContext('2d');
    const n = this.to.length;
    if (!g) return false;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, height);
    if (n === 0) return false;
    let e = 1;
    if (this.from) {
      const p = Math.min(1, (performance.now() - this.started) / 620);
      e = 1 - (1 - p) ** 4;
      if (p >= 1) this.from = null;
    }
    const C = this.colour;
    const x0 = this.zero;
    const at = (i: number, j: 0 | 1 | 2): number => {
      const k = clamp(i, 0, n - 1);
      const t = this.to[k];
      if (!t) return 0;
      const f = this.from?.[k];
      return f ? f[j] + (t[j] - f[j]) * e : t[j];
    };
    const a = Math.max(0, Math.floor(top / row) - 1);
    const z = Math.min(n - 1, Math.ceil((top + height) / row) + 1);
    const Y = (i: number) => i * row - top + row / 2;
    const flat = row * 0.2;
    // The edge of the water from the first row in view to the last, or back again.
    const edge = (j: 0 | 1 | 2, back = false): void => {
      const s = back ? -1 : 1;
      const start = back ? z : a;
      const end = back ? a : z;
      g.lineTo(x0 + at(start, j), Y(start) - (s * row) / 2);
      for (let i = start; ; i += s) {
        const x = x0 + at(i, j);
        g.lineTo(x, Y(i) + s * flat);
        if (i === end) break;
        const nx = x0 + at(i + s, j);
        const y1 = Y(i) + s * flat;
        const y2 = Y(i + s) - s * flat;
        g.bezierCurveTo(x, (y1 + y2) / 2, nx, (y1 + y2) / 2, nx, y2);
      }
      g.lineTo(x0 + at(end, j), Y(end) + (s * row) / 2);
    };
    const y1 = Y(a) - row / 2;
    const y2 = Y(z) + row / 2;
    g.fillStyle = C.side;
    g.fillRect(0, y1, w, y2 - y1);
    g.fillStyle = C.dry;
    g.fillRect(x0, y1, w - x0, y2 - y1);
    const sea = g.createLinearGradient(0, 0, w, 0);
    sea.addColorStop(0, C.sea1);
    sea.addColorStop(1, C.sea2);
    g.fillStyle = sea;
    g.beginPath();
    g.moveTo(w, y1);
    edge(1);
    g.lineTo(w, y2);
    g.closePath();
    g.fill();
    // The part that isn't sure, or that the tide has taken: pale, without a hard edge.
    g.fillStyle = C.foam;
    g.globalAlpha = 0.34;
    for (const [j, k] of [
      [0, 1],
      [1, 2],
    ] as const) {
      g.beginPath();
      g.moveTo(x0 + at(a, j), y1);
      edge(j);
      edge(k, true);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = C.foam;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x0 + at(a, 1), y1);
    edge(1);
    g.stroke();
    g.strokeStyle = C.ink;
    g.beginPath();
    g.moveTo(x0, y1);
    g.lineTo(x0, y2);
    g.stroke();
    for (let i = a; i <= z; i++) {
      const y = Y(i);
      if (!this.to[i]) this.gap(g, i, y, row);
      const over = this.over[i] ?? 0;
      if (over !== 0) {
        // This one goes on beyond the edge.
        const x = over < 0 ? 7 : w - 7;
        g.fillStyle = over < 0 ? C.ink : C.paper;
        g.beginPath();
        g.moveTo(x - over * -5, y);
        g.lineTo(x - over * 1, y - 5);
        g.lineTo(x - over * 1, y + 5);
        g.closePath();
        g.fill();
      }
      if (this.to[i] && i === selected) {
        g.strokeStyle = C.paper;
        g.lineWidth = 2.5;
        g.fillStyle = C.act;
        g.beginPath();
        g.arc(x0 + at(i, 1), y, 6, 0, 7);
        g.fill();
        g.stroke();
      }
    }
    return this.from !== null;
  }
  /** Nobody knows where the water is here, so the shore lies in fog. */
  private gap(g: CanvasRenderingContext2D, _: number, y: number, row: number): void {
    const C = this.colour;
    const w = this.width;
    g.fillStyle = C.side;
    g.fillRect(0, y - row / 2, w, row + 0.5);
    const mist = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, C.paper);
    mist.addColorStop(1, 'transparent');
    g.save();
    g.translate(this.zero, y);
    g.scale(w * 0.42, row * 0.46);
    g.fillStyle = mist;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
    g.strokeStyle = C.soft;
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.setLineDash([1, 7]);
    g.beginPath();
    g.moveTo(this.zero, y - row / 2 + 5);
    g.lineTo(this.zero, y + row / 2 - 4);
    g.stroke();
    g.setLineDash([]);
    g.lineCap = 'butt';
  }
  /** The whole list as one narrow shore. */
  overview(canvas: HTMLCanvasElement, w: number, h: number): void {
    const d = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const g = canvas.getContext('2d');
    const n = this.to.length;
    if (!g || n === 0 || h < 2) return;
    const C = this.colour;
    const q = (w / 2 - 3) / Math.sqrt(Math.min(1500, this.reach)) / this.k;
    g.scale(d, d);
    g.fillStyle = C.side;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.dry;
    g.fillRect(w / 2, 0, w / 2, h);
    g.fillStyle = C.sea1;
    const bins = Math.max(1, Math.min(n, Math.round(h / 7)));
    const xs = Array.from({ length: bins }, (_, b) => {
      const part = this.to
        .slice(Math.floor((b * n) / bins), Math.max(1, Math.floor(((b + 1) * n) / bins)))
        .filter((t) => t !== null);
      return part.length ? w / 2 + (part.reduce((s, t) => s + t[1], 0) / part.length) * q : w;
    });
    g.beginPath();
    g.moveTo(w, 0);
    g.lineTo(xs[0] ?? w / 2, 0);
    xs.forEach((x, i) => {
      const y = ((i + 0.5) / bins) * h;
      if (i === 0) return g.lineTo(x, y);
      const before = ((i - 0.5) / bins) * h;
      return g.bezierCurveTo(xs[i - 1] ?? x, (y + before) / 2, x, (y + before) / 2, x, y);
    });
    g.lineTo(xs[bins - 1] ?? w / 2, h);
    g.lineTo(w, h);
    g.fill();
    g.fillStyle = C.ink;
    g.fillRect(w / 2 - 0.75, 0, 1.5, h);
  }
}
