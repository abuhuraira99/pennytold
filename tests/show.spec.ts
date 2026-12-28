import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import shops from '../apps/web/src/show/shops.json' with { type: 'json' };
import { hardShapes } from './soft.ts';

test('the whole story by keyboard: drop, count, three months, one of yours', async ({ page }) => {
  await page.goto('/?shop=hollow-pine');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'One of these three goes tonight.',
  );
  await page.getByRole('button', { name: 'Drop it, the teapot' }).press('Enter');
  await page.getByRole('button', { name: 'Pause' }).press('Enter');
  const next = page.getByRole('button', { name: 'One step on' });
  await next.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('First, the maker.');
  await page.getByRole('button', { name: 'To the end' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The lunch box is under water.');
  await page.getByRole('button', { name: /^Parcels that came back/ }).press('Enter');
  await expect(page.locator('.aside')).toContainText('118 of 647 came back');
  await page.getByRole('button', { name: 'See three months pass' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Three months later', {
    timeout: 10_000,
  });
  await expect(page.locator('.say')).toContainText('Marta is $3,418 short');
  await page.getByRole('button', { name: 'Now try one of yours' }).press('Enter');
  await page.getByLabel('It costs you').fill('30');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('You would lose');
  await page.getByRole('link', { name: 'See what January does to it' }).press('Enter');
  await expect(page.getByLabel('It costs you')).toHaveValue('30');
});

test('left alone, the count takes less than half a minute', async ({ page }) => {
  await page.goto('/?shop=quiet-fox');
  await page
    .locator('.ship')
    .nth(1)
    .click({ position: { x: 60, y: 60 } });
  const t = Date.now();
  await expect(page.getByRole('button', { name: 'See three months pass' })).toBeVisible({
    timeout: 30_000,
  });
  expect(Date.now() - t).toBeLessThan(26_000);
});

test('every shop ends where its figures say', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const s of shops)
    for (const g of s.products) {
      await page.goto(`/?shop=${s.id}`);
      await page
        .getByRole('button', { name: `Drop it, the ${g.name.toLowerCase()}`, exact: true })
        .click();
      await page.getByRole('button', { name: 'To the end' }).click();
      const text = await page.locator('.say').textContent();
      expect(
        text?.startsWith(s.products.find((x) => x.sku === s.go)?.left === undefined ? '' : 'The '),
      ).toBe(true);
      expect(text?.includes('You were right.')).toBe(g.sku === s.go);
      expect(text).not.toMatch(/undefined|NaN/);
    }
});

test('nothing lies on the list of costs, however low the window is', async ({ page }) => {
  for (const [width, height] of [
    [1440, 860],
    [1440, 810],
    [1366, 768],
    [1280, 720],
    [1366, 650],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/?shop=hollow-pine');
    await page.getByRole('button', { name: 'Drop it, the teapot' }).click();
    await page.getByRole('button', { name: 'To the end' }).click();
    await expect(page.locator('.legend')).toBeVisible();
    const row = (await page.locator('.tr.part').last().boundingBox())!;
    const note = (await page.locator('.aside').boundingBox())!;
    expect(row.y + row.height, `${width} x ${height}`).toBeLessThanOrEqual(note.y + 1);
  }
});

test('another shop on every visit', async ({ page }) => {
  const seen = new Set<string>();
  for (let i = 0; i < shops.length; i++) {
    await page.goto('/');
    seen.add((await page.locator('.say p').first().textContent()) ?? '');
  }
  expect(seen.size).toBe(shops.length);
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
    for (const look of ['dusk', 'dawn']) {
      await page.goto('/?shop=second-kettle');
      await page.locator(`.looks button:has(.${look})`).click();
      const look1 = async (state: string) => {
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
      };
      await look1('choose');
      await page.getByRole('button', { name: 'Drop it, the stove kettle' }).click();
      await page.getByRole('button', { name: 'To the end' }).click();
      await look1('told');
      await page.getByRole('button', { name: 'See three months pass' }).click();
      await page.getByRole('button', { name: 'Now try one of yours' }).click({ timeout: 8000 });
      await look1('yours');
    }
  });
