import type { Page } from '@playwright/test';

/** A shape that is harder than the design allows. */
export interface Hard {
  readonly where: string;
  readonly why: string;
}
/**
 * Measures softness in the running page. Every filled or outlined shape wider than 24 px has a radius
 * of at least 10, or is a pill. An element can carry data-hard="reason" when it has a written reason.
 */
export const hardShapes = (page: Page): Promise<Hard[]> =>
  page.evaluate(() => {
    const out: { where: string; why: string }[] = [];
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}`;
    const clear = (c: string) => c === 'transparent' || /, 0\)$|\/ 0\)$/.test(c);
    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      if (e.closest('svg, canvas, [data-hard]')) continue;
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (s.visibility === 'hidden' || s.opacity === '0' || r.width < 24 || r.height < 8) continue;
      if (/uppercase|small-caps/.test(`${s.textTransform} ${s.fontVariantCaps}`))
        out.push({ where: name(e), why: 'capitals' });
      if (s.color === 'rgb(0, 0, 0)' && e.childNodes.length && e.innerText?.trim())
        out.push({ where: name(e), why: 'pure black text' });
      const filled = !clear(s.backgroundColor) || s.backgroundImage !== 'none';
      const lined = ['Top', 'Right', 'Bottom', 'Left'].filter(
        (side) =>
          parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
          !clear(s.getPropertyValue(`border-${side.toLowerCase()}-color`)),
      );
      if (!filled && lined.length === 0) continue;
      const whole =
        r.width >= innerWidth - 2 && (r.height >= innerHeight - 2 || e === document.body);
      if (whole) continue;
      if (r.width >= innerWidth - 2 && r.top <= 1 && r.height < 120)
        out.push({ where: name(e), why: 'a solid bar across the top' });
      const radii = [
        'border-top-left-radius',
        'border-top-right-radius',
        'border-bottom-left-radius',
        'border-bottom-right-radius',
      ].map((k) => {
        const v = s.getPropertyValue(k).split(' ')[0] ?? '0';
        return v.endsWith('%')
          ? (parseFloat(v) / 100) * Math.min(r.width, r.height)
          : parseFloat(v);
      });
      const need = Math.min(10, Math.min(r.width, r.height) / 2 - 0.5);
      // A shape that runs off the screen may be straight where nobody sees it.
      const least = Math.min(...radii);
      const open = r.bottom >= innerHeight - 1 || r.top <= 0 ? Math.max(...radii) : least;
      if (open < need)
        out.push({
          where: name(e),
          why: `radius ${open} on ${Math.round(r.width)} by ${Math.round(r.height)}`,
        });
    }
    return out;
  });
