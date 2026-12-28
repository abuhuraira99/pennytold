import { Bay } from './harbour/bay.ts';
import { Ship, type Load } from './harbour/ship.ts';
import { DEFS } from './harbour/svg.ts';

export interface Drawn {
  /** In cents. */
  readonly price: number;
  readonly share: number;
  readonly loads: readonly Load[];
  readonly label: string;
}

/**
 * The head of a page that is sent as one file: the bay with its ships as a still picture, the
 * colours and the typeface. It needs no script and loads nothing.
 */
export async function letterhead(
  ships: readonly Drawn[],
): Promise<{ readonly css: string; readonly picture: string }> {
  const [a, b] = await Promise.all([
    import('../public/fonts/Livvic-500.woff2?inline'),
    import('../public/fonts/Livvic-700.woff2?inline'),
  ]);
  const W = 1200;
  const H = 340;
  const water = 218;
  const bay = new Bay();
  bay.draw({ width: W, height: H, water, swell: 1.7, sun: [0.93, 0.3] });
  const each = (W - 60) / Math.max(1, ships.length);
  ships.forEach((s, i) => {
    const unit = s.price <= 4500 ? 100 : s.price <= 9000 ? 200 : s.price <= 22_000 ? 500 : 2000;
    const ship = new Ship({
      bays: Math.max(4, Math.min(16, Math.ceil(s.price / unit / 3.4))),
      boxWidth: 26,
      boxHeight: 11.5,
      scale: 1.05,
      price: s.price,
      unit,
    });
    ship.carry(s.loads).show(true);
    ship.el.classList.add('open');
    bay.add(ship, 30 + each * i + (ships.length === 1 ? 30 : (each - ship.length) / 2));
    ship.lie(s.share, true);
  });
  bay.still();
  const names = ships
    .map((s, i) => {
      const x = ships.length === 1 ? 30 : 30 + each * i + each / 2;
      return `<text x="${x}" y="276" fill="#fffaf7" font-size="17" font-weight="700"${ships.length === 1 ? '' : ' text-anchor="middle"'}>${s.label.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c)}</text>`;
    })
    .join('');
  // The rules of the page that these drawings use, and the colours of Dusk.
  const rules: string[] = [];
  for (const sheet of document.styleSheets)
    for (const r of sheet.cssRules)
      if (r instanceof CSSStyleRule) {
        if (r.selectorText === ':root') rules.push(r.cssText);
        else if (
          !/:hover|:focus|body|html|\*/.test(r.selectorText) &&
          used(bay.svg, r.selectorText)
        )
          rules.push(r.cssText);
      }
  // Patterns and gradients have classes of their own.
  for (const c of ['g1', 'g2', 'g3', 'g4', 'g5', 'cor', 'net'])
    if (!rules.some((r) => r.startsWith(`.${c} `)))
      for (const sheet of document.styleSheets)
        for (const r of sheet.cssRules)
          if (r instanceof CSSStyleRule && r.selectorText === `.${c}`) rules.push(r.cssText);
  const svg = bay.svg.outerHTML.replace(/<\/svg>$/, `${names}</svg>`);
  return {
    css: `@font-face{font-family:Livvic;font-weight:500;src:url(${a.default}) format("woff2")}@font-face{font-family:Livvic;font-weight:700;src:url(${b.default}) format("woff2")}${rules.join('')}.bay{display:block;width:100%;height:auto;aspect-ratio:1200/340;min-height:200px;overflow:hidden}.bay svg{display:block;width:100%;height:100%}`,
    picture: `${DEFS}<div class="bay" aria-hidden="true">${svg.replace('<svg ', '<svg preserveAspectRatio="xMinYMax slice" ')}</div>`,
  };
}
const used = (root: Element, selector: string): boolean => {
  try {
    return root.matches(selector) || root.querySelector(selector) !== null;
  } catch {
    return false;
  }
};
