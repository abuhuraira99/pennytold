/**
 * One million settlement lines through the real page, in a real browser.
 *
 *   npm run build && npm run preview      in one window
 *   node scripts/measure-million.ts       in another
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import * as w from '@pennytold/worlds';

const dir = process.argv[2] ?? 'local/million';
mkdirSync(dir, { recursive: true });
const files: string[] = [];
let lines = 0;
let sum = 0;
for (let i = 0; lines < 1_000_000; i++) {
  const h = w.live(w.makeBusiness(`million-${i}`, 184, 60));
  for (const p of w.payouts(h)) {
    // Sixty products each, told apart, so that the whole client has hundreds.
    const text = w.settlementText({
      ...p,
      lines: p.lines.map((l) => (l.sku ? { ...l, sku: `${i}-${l.sku}` } : l)),
    });
    lines += p.lines.length;
    sum += p.lines.reduce((a, l) => a + l.cents, 0);
    const f = `${dir}/${i}-${p.start}.txt`;
    writeFileSync(f, text);
    files.push(f);
  }
}
console.log(`${files.length} files, ${lines.toLocaleString('en-US')} lines`);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:5402/desk/');
await p.evaluate(() => {
  const s = window as unknown as { worst: number };
  s.worst = 0;
  let last = performance.now();
  const tick = () => {
    const n = performance.now();
    s.worst = Math.max(s.worst, n - last);
    last = n;
    requestAnimationFrame(tick);
  };
  tick();
});
const t = performance.now();
await p.locator('input[type=file]').first().setInputFiles(files);
await p.locator('.row').first().waitFor({ timeout: 170_000 });
console.log(
  `shown after ${((performance.now() - t) / 1000).toFixed(1)} s, longest pause of the page ${Math.round(await p.evaluate(() => (window as unknown as { worst: number }).worst))} ms`,
);
await p.locator('.client-bar nav').getByRole('button', { name: 'Books' }).click();
console.log(await p.locator('.page-say').innerText());
const shown = await p.locator('.pays button > :nth-child(2)').allInnerTexts();
const added = shown.reduce(
  (a, s) => a + Math.round(Number(s.split('\n')[0]!.replace('−', '-').replace(/[$,]/g, '')) * 100),
  0,
);
console.log(
  added === sum
    ? 'The payouts on the page add up to every cent that was written'
    : `Off by ${added - sum} cents`,
);
await b.close();
