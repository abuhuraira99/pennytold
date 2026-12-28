import { Bay, type Crane } from '../harbour/bay.ts';
import { Ship } from '../harbour/ship.ts';
import { calm } from '../harbour/svg.ts';
import { STEPS, type Goods, type Told } from './tales.ts';

/** Where the middle of each ship is, so that the figures can stand under it. */
export interface Places {
  readonly centres: readonly number[];
  readonly water: number;
  readonly height: number;
}
const ORDER = STEPS.map((s) => s.id);
const loads = (g: Goods) =>
  ORDER.flatMap((id) => g.parts.filter((p) => p.id === id && p.cents > 0));

/** Three ships at the quay, each with a crane. The page tells it what happens, and it moves. */
export class Stage {
  readonly bay = new Bay();
  private ships: Ship[] = [];
  private cranes: Crane[] = [];
  private shop: Told | null = null;
  private aboard = 0;

  /** Draws the shop into the room there is. */
  draw(shop: Told, width: number, height: number, small: boolean): Places {
    this.shop = shop;
    this.aboard = 0;
    const water = Math.round(height * (small ? 0.42 : 0.455));
    const bays = shop.products.map((g) => Math.max(4, Math.ceil(g.price / 100 / 3.7)));
    const all = bays.reduce((a, b) => a + b, 0);
    const left = small ? 12 : Math.max(250, width * 0.19);
    const room = width - left - (small ? 12 : 56);
    // The ships are as large as the bay allows, and never larger than they look good.
    const k = small
      ? 0.42
      : Math.min(1.12, Math.max(0.7, (width / 1440) * Math.min(1, 24 / all + 0.12)));
    const box = Math.min(small ? 8.4 : 24 * k, (room - shop.products.length * 102 * k - 40) / all);
    const boxHeight = small ? 5.4 : 11 * k;
    this.bay.draw({
      width,
      height,
      water,
      quay: [small ? -20 : left - 46, width + 30],
      quayHeight: small ? 8 : 15,
      sun: small ? [0.8, 0.93] : [0.63, 0.34],
      swell: small ? 1 : 1.7,
    });
    const lengths = bays.map((b) => b * box + 102 * k);
    const gap = Math.max(
      4,
      (room - lengths.reduce((a, b) => a + b, 0)) / Math.max(1, shop.products.length - 1),
    );
    let x = left;
    this.ships = [];
    this.cranes = [];
    shop.products.forEach((g, i) => {
      const ship = new Ship({
        bays: bays[i] ?? 6,
        boxWidth: box,
        boxHeight,
        scale: k,
        price: g.price,
        covered: true,
      });
      ship.el.dataset.sku = g.sku;
      ship.carry(loads(g)).show(new Set());
      this.bay.add(ship, x);
      this.cranes.push(this.bay.crane(ship, small ? 70 : 138 * k));
      this.ships.push(ship);
      x += (lengths[i] ?? 0) + gap;
    });
    return {
      centres: this.ships.map((s) => Math.round(s.x + s.aft + (s.length - 102 * k) / 2)),
      water,
      height,
    };
  }
  /** As the dashboard sees it: covered freight, everything a little above the water. */
  cover(): void {
    this.shop?.products.forEach((g, i) => {
      const s = this.ships[i];
      s?.el.classList.remove('open');
      // The dashboard's own share of a sale, so its ships lie as deep as it believes.
      s?.lie(Math.max(-0.02, g.dashboard / Math.max(1, g.sold) / g.price), true);
      s?.show(new Set());
    });
    this.aboard = 0;
  }
  /** Takes the covers off. Every ship is empty and rides high. */
  open(now = false): void {
    for (const s of this.ships) {
      s.el.classList.add('open');
      s.show(new Set());
      s.lie(1, now);
    }
    this.aboard = 0;
  }
  private left(g: Goods, steps: number): number {
    const on = new Set(ORDER.slice(0, steps));
    return (g.price - g.parts.reduce((a, p) => a + (on.has(p.id) ? p.cents : 0), 0)) / g.price;
  }
  /** Brings the ships to the state after so many steps. Goes there at once unless `load` is set. */
  to(steps: number, load = false): void {
    const shop = this.shop;
    if (!shop) return;
    for (const c of this.cranes) c.cancel();
    const before = new Set(ORDER.slice(0, load ? steps - 1 : steps));
    shop.products.forEach((g, i) => {
      const s = this.ships[i];
      const c = this.cranes[i];
      if (!s || !c) return;
      s.show(before);
      const id = ORDER[steps - 1];
      const boxes = s.boxes.filter((b) => b.load.id === id);
      if (!load || calm() || boxes.length === 0) {
        s.show(new Set(ORDER.slice(0, steps)));
        s.lie(this.left(g, steps), !load);
        return;
      }
      // The ship settles container by container, as they land.
      let landed = 0;
      const start = this.left(g, steps - 1);
      s.lie(start);
      c.load(boxes, (b) => {
        landed += b.cents;
        s.lie(start - landed / g.price);
      });
    });
    this.aboard = steps;
  }
  get steps(): number {
    return this.aboard;
  }
  get busy(): boolean {
    return this.cranes.some((c) => c.busy);
  }
  point(sku: string | null, load: string | null): void {
    this.shop?.products.forEach((g, i) =>
      this.ships[i]?.point(sku === null || g.sku === sku ? load : null),
    );
  }
  /** One ship leaves the bay to the right. The others wait. */
  sail(sku: string | null): Promise<void> {
    const i = this.shop?.products.findIndex((g) => g.sku === sku) ?? -1;
    const s = this.ships[i];
    if (!s || calm()) return Promise.resolve();
    this.ships.forEach((x, k) => {
      if (k !== i) x.tarpaulin(true);
      if (k !== i) x.el.classList.remove('open');
    });
    const from = s.x;
    const start = performance.now();
    return new Promise((ok) => {
      const go = (now: number) => {
        const p = Math.min(1, (now - start) / 1100);
        // Slowly off the quay, and faster once she is free.
        s.x = from + p * p * (this.bay.svg.clientWidth - from + 80);
        this.bay.wake();
        if (p < 1) requestAnimationFrame(go);
        else ok();
      };
      requestAnimationFrame(go);
    });
  }
  /** Two ships, one for each choice, lying as deep as the till is full. */
  later(
    width: number,
    height: number,
    small: boolean,
    months: readonly (readonly number[])[],
  ): Places {
    const water = Math.round(height * (small ? 0.42 : 0.455));
    const k = small ? 0.62 : 1.05;
    this.bay.draw({
      width,
      height,
      water,
      sun: small ? [0.88, 0.93] : [0.93, 0.42],
      swell: small ? 1.1 : 2,
    });
    this.cranes = [];
    const lanes = small ? [0.34, 0.72] : [0.4, 0.74];
    this.ships = months.map((_, i) => {
      const s = new Ship({
        bays: 6,
        boxWidth: 24 * k,
        boxHeight: 11 * k,
        scale: k,
        price: 2200,
        covered: true,
      });
      this.bay.add(s, width * (lanes[i] ?? 0.5) - s.length / 2);
      s.lie(0.04, true);
      return s;
    });
    return { centres: lanes.map((l) => Math.round(width * l)), water, height };
  }
  month(tills: readonly number[]): void {
    // Six thousand dollars is a ship that rides high.
    tills.forEach((cents, i) => this.ships[i]?.lie(cents / 600_000));
  }
}
