import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { catalogue, costFile, feePreviewFile, inventoryFile } from '@pennytold/worlds';
import { readFileSync } from 'node:fs';
import { hardShapes } from './soft.ts';

const file = (name: string, text: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
});
const DAY = '/january/?day=2026-12-28';
const sample = async (page: Page) => {
  await page.goto(DAY);
  await page.getByRole('button', { name: 'Look at a sample shop' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /The new fees put \d+ products under/,
  );
  await expect(page.locator('.detail h2')).toBeVisible();
};

test('nothing from a file leaves the browser', async ({ page }) => {
  const marker = 'SECRET-SKU-4711';
  const sent: string[] = [];
  await page.goto(DAY);
  await page.waitForLoadState('networkidle');
  page.on('request', (r) => {
    // The worker is the page's own program. Its address carries nothing of the visitor.
    if (!r.url().startsWith('blob:')) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`);
  });
  page.on('websocket', (w) => sent.push(w.url()));
  const lines = catalogue('private', 40).map((l, i) =>
    i === 0 ? { ...l, sku: marker, name: marker } : l,
  );
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([file('fees.txt', feePreviewFile(lines)), file('costs.csv', costFile(lines))]);
  await expect(page.locator('.row').first()).toBeVisible();
  await page.getByRole('searchbox').fill(marker);
  await expect(page.locator('.row')).toHaveCount(1);
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Make a page to send' }).click(),
  ]);
  expect(readFileSync(await d.path(), 'utf8')).not.toMatch(/<script|https?:\/\/(?!www\.w3\.org)/);
  await page.waitForTimeout(500);
  expect(sent.filter((s) => !/\/assets\/(?:worker|Livvic)-[\w-]+\.js/.test(s))).toEqual([]);
  expect(sent.join(' ')).not.toContain(marker);
  // And if some code tried, the browser would refuse.
  const refused = await page.evaluate(() =>
    fetch('https://example.com/').then(
      () => false,
      () => true,
    ),
  );
  expect(refused).toBe(true);
});

test('a file check from start to finish, by keyboard', async ({ page }) => {
  await sample(page);
  const list = page.getByRole('listbox');
  await list.focus();
  const first = await page.locator('.detail h2').textContent();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.detail h2')).not.toHaveText(first ?? '');
  await page.keyboard.press('End');
  await expect(page.locator('.row.on')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.locator('.detail h2')).toHaveText(first ?? '');
});

test('a missing cost can be typed in, and the product leaves its pile', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: /^No cost yet/ }).click();
  await page.locator('.row').first().click();
  await page.getByLabel('What does one cost you, delivered to Amazon?').fill('1.00');
  await page.getByRole('button', { name: 'Count it' }).click();
  await expect(page.locator('.detail .lead')).toContainText('You keep');
  await expect(page.getByRole('button', { name: /^No cost yet/ })).toContainText('23');
});

test('without a cost it asks for one, and a list of deliveries is one', async ({ page }) => {
  const lines = catalogue('look', 6);
  const file = (name: string, text: string) => ({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await page.goto(DAY);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles(file('fee-preview.txt', feePreviewFile(lines, '2026-12-28')));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What do your products cost?');
  const deliveries = [
    'sku,day,units,goods,freight,duty,prep,currency,rate',
    ...lines.flatMap((l) => [
      `${l.sku},2026-03-01,30,1.00,0.10,0,0,USD,`,
      `${l.sku},2026-08-01,30,1.20,0.10,0,0,USD,`,
    ]),
  ].join('\n');
  await page.locator('input[type=file]').last().setInputFiles(file('deliveries.csv', deliveries));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('under');
  // Units of a delivery are no sales of a month.
  await expect(page.locator('.result-say')).not.toContainText('a month compared');
});

test('another price answers under the finger', async ({ page }) => {
  await sample(page);
  const slider = page.getByRole('slider');
  await slider.focus();
  const before = await page.locator('.try output').textContent();
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight');
  await expect(page.locator('.try output')).not.toHaveText(before ?? '');
  await expect(page.locator('.try p')).toContainText(/You would (keep|lose)/);
});

test('one product by hand', async ({ page }) => {
  await page.goto(DAY);
  await page.getByLabel('Thinnest side').fill('0.76');
  await page.getByLabel('Packed weight').fill('10');
  await page.getByLabel('You sell it for').fill('24.99');
  await expect(page.locator('.advice')).toContainText(
    'Your box is 0.76 in thick. At 0.75 in it costs',
  );
  await page.getByLabel('It costs you').fill('');
  await expect(page.locator('.start-left')).toContainText('Fill in the fields');
});

test('files that aren’t what they should be', async ({ page }) => {
  await page.goto(DAY);
  const input = page.locator('input[type=file]').first();
  await input.setInputFiles([file('visits.csv', 'date,visits\n2026-01-01,4\n')]);
  await expect(page.getByRole('alert')).toContainText(
    'visits.csv isn’t one of these files. Its first columns are date, visits',
  );
  await input.setInputFiles([file('broken.xlsx', 'PK\u0003\u0004 not really')]);
  await expect(page.getByRole('alert').first()).toContainText('broken.xlsx couldn’t be read');
});

test('after 15 January the page asks another question', async ({ page }) => {
  await page.goto('/january/?day=2027-01-20');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'What did the January fees do to your products?',
  );
  await expect(page.getByRole('button', { name: 'Today' })).toHaveCount(0);
  const lines = catalogue('look', 60);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      file('f.txt', feePreviewFile(lines, '2027-01-20')),
      file('i.csv', inventoryFile(lines, '2027-01-20')),
      file('c.csv', costFile(lines)),
    ]);
  await expect(page.locator('.result-say p')).toContainText('Every fee agrees');
});

for (const [name, width, height] of [
  ['desktop', 1440, 900],
  ['small desktop', 1024, 768],
  ['tablet', 768, 1024],
  ['phone', 390, 844],
] as const)
  test(`soft, accessible and inside the screen: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const look of ['Dusk', 'Dawn'])
      for (const state of ['start', 'result']) {
        await page.goto(DAY);
        await page.locator(`.looks button:has(.${look.toLowerCase()})`).click();
        if (state === 'result') {
          await page.getByRole('button', { name: 'Look at a sample shop' }).click();
          await expect(page.locator('.row').first()).toBeVisible();
          await page.waitForTimeout(300);
        }
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(
          axe.violations.map(
            (v) =>
              `${look} ${state}: ${v.id} ${v.nodes
                .map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)
                .join(' | ')
                .slice(0, 500)}`,
          ),
        ).toEqual([]);
        expect(
          (await hardShapes(page)).map((h) => `${look} ${state}: ${h.where} ${h.why}`),
        ).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0);
      }
  });
