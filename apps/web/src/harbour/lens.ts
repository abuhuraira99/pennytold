import { calm, clamp, lift, nextId, NS, rep } from './svg.ts';

/**
 * The load line close up: the ship's side, the mark and the water. The same picture is the logo at
 * 40 pixels and the answer for one product at 240. The height of the waves is what isn't known.
 */
export class Lens {
  readonly el: SVGSVGElement;
  private readonly size: number;
  private readonly water: SVGPathElement;
  private readonly skin: SVGPathElement;
  private readonly reach: SVGGElement;
  private readonly travel: number;
  private level = 0;
  private goal = 0;
  private speed = 0;
  private wave = 0;
  private waveGoal = 0;
  private last = 0;
  private frame = 0;

  constructor(size: number, o: { readonly fine?: boolean } = {}) {
    this.size = size;
    const id = nextId();
    const s = size;
    const c = s / 2;
    this.travel = s * 0.42;
    this.el = document.createElementNS(NS, 'svg');
    this.el.setAttribute('class', 'lens');
    this.el.setAttribute('viewBox', `0 0 ${s} ${s}`);
    this.el.setAttribute('width', String(s));
    this.el.setAttribute('height', String(s));
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = `<clipPath id="${id}"><circle cx="${c}" cy="${c}" r="${c}"/></clipPath><g clip-path="url(#${id})"><rect width="${s}" height="${c}" class="hull"/><rect y="${c}" width="${s}" height="${c}" class="under"/>${
      o.fine === false
        ? ''
        : rep(
            9,
            (i) =>
              `<path d="M${s * 0.8} ${c + (i - 4) * s * 0.094}h${s * (i % 2 ? 0.045 : 0.09)}" class="${i < 4 ? 'tk1' : 'tk2'}" stroke-width="${s * 0.012}"/>`,
          )
    }<path d="M${s * 0.2} ${c}H${s * 0.8}" class="mk2" stroke-width="${s * 0.05}"/><circle cx="${c}" cy="${c}" r="${s * 0.17}" class="mk2" stroke-width="${s * 0.05}"/><g class="hi"></g><path class="wat"/><path class="wsk" stroke-width="${Math.max(1.5, s * 0.012)}"/></g>`;
    this.water = this.el.querySelector('.wat') as SVGPathElement;
    this.skin = this.el.querySelector('.wsk') as SVGPathElement;
    this.reach = this.el.querySelector('.hi') as SVGGElement;
  }
  /** `share` of the price that is left, with the hardest and the kindest count around it. */
  set(share: number, low?: number, high?: number, now = false): this {
    this.goal = lift(share) * this.travel;
    if (low === undefined || high === undefined) {
      this.waveGoal = 1;
      this.reach.innerHTML = '';
    } else {
      const c = this.size / 2;
      const a = c + lift(high) * this.travel;
      const b = c + lift(low) * this.travel;
      this.waveGoal = clamp((a - b) / 2, 1, this.size * 0.3);
      this.reach.innerHTML = `<rect y="${b}" width="${this.size}" height="${Math.max(2, a - b)}" class="reach"/>`;
    }
    if (now || calm()) {
      this.level = this.goal;
      this.wave = this.waveGoal;
      this.speed = 0;
    }
    this.last = performance.now();
    this.paint(0);
    if (!this.frame) this.frame = requestAnimationFrame(this.step);
    return this;
  }
  private paint(t: number): void {
    const s = this.size;
    const c = s / 2;
    const points: string[] = [];
    for (let i = 0; i <= 16; i++) {
      const x = (i / 16) * s;
      points.push(
        `${x.toFixed(1)} ${(c + this.level + this.wave * 0.62 * Math.sin((x / s) * 7 + t * 1.25) * (0.75 + 0.25 * Math.sin(t * 0.7))).toFixed(1)}`,
      );
    }
    const line = `M${points.join('L')}`;
    this.skin.setAttribute('d', line);
    this.water.setAttribute('d', `${line}V${s}H0z`);
  }
  private readonly step = (now: number): void => {
    this.frame = 0;
    if (!this.el.isConnected) return;
    const dt = Math.min(0.034, (now - this.last) / 1000);
    this.last = now;
    this.speed += ((this.goal - this.level) * 70 - this.speed * 9) * dt;
    this.level += this.speed * dt;
    this.wave += (this.waveGoal - this.wave) * Math.min(1, dt * 6);
    const quiet = calm();
    this.paint(quiet ? 1 : now / 1000);
    // Small ones, such as the logo, come to rest. A page with many of them stays cool.
    const resting =
      this.size < 100 && Math.abs(this.speed) < 0.5 && Math.abs(this.goal - this.level) < 0.1;
    if (!quiet && !resting) this.frame = requestAnimationFrame(this.step);
  };
  /** Starts the water again after it has come to rest or the drawing was put back into the page. */
  wake(): void {
    this.last = performance.now();
    if (!this.frame) this.frame = requestAnimationFrame(this.step);
  }
}
