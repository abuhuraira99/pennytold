/**
 * How long until the first page can be used on a slow line? Cold cache, 1 Mbit/s, 40 ms away.
 * "Usable" is the moment a product can be dropped and the page answers.
 *
 *   npm run build && npm run preview     (in another window)
 *   node scripts/measure-line.mjs
 */
import { chromium } from '@playwright/test';

const pages = [
  ['/?shop=hollow-pine', '.go .btn', '.ctl'],
  ['/january/', 'text=Look at a sample shop', null],
];
const b = await chromium.launch();
for (const [path, ready, answer] of pages) {
  const times = [];
  let bytes = 0;
  for (let i = 0; i < 3; i++) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 1_000_000 / 8,
      uploadThroughput: 500_000 / 8,
    });
    bytes = 0;
    cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
    const t = performance.now();
    await p.goto(`http://localhost:5402${path}`, { waitUntil: 'commit' });
    await p.locator(ready).first().waitFor();
    if (answer) {
      await p.locator(ready).first().click();
      await p.locator(answer).waitFor();
    }
    times.push(performance.now() - t);
    await p.waitForLoadState('networkidle');
    await c.close();
  }
  times.sort((a, z) => a - z);
  console.log(
    path,
    'usable after',
    Math.round(times[1]),
    'ms (median of 3),',
    Math.round(bytes / 1024),
    'kB in all',
  );
}
await b.close();
