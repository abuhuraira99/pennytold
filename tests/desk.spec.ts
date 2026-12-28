import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { daysBetween, live, sampleFiles, SHOPS } from '@pennytold/worlds';
import { readFileSync } from 'node:fs';
import { hardShapes } from './soft.ts';

const PASS = 'a long enough phrase';
const filesOf = (i: number) => {
  const b = SHOPS[i]!.business;
  return sampleFiles(live(b), daysBetween(b.start, '2026-12-10')).map((f) => ({
    name: f.name,
    mimeType: 'text/plain',
    buffer: Buffer.from(f.text),
  }));
};
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const tab = (page: Page, name: string) =>
  page.locator('.client-bar nav').getByRole('button', { name });
const openSample = async (page: Page, id: string) => {
  await page.goto(`/desk/?sample=${id}`);
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
};
const number = (s: string) => Number(s.replace(/−/g, '-').replace(/[$,+\s]/g, ''));

test('a sample agency: the morning view, one client, and back', async ({ page }) => {
  await page.goto('/desk/');
  await page.getByRole('button', { name: 'Look around in a sample agency' }).click();
  await expect(page.locator('.client')).toHaveCount(6, { timeout: 40_000 });
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(heading(page)).toContainText('of 6 clients need a look');
  await expect(page.locator('.client', { hasText: 'Quiet Fox' })).toContainText('payout missing');
  await expect(page.locator('.client', { hasText: 'Second Kettle' })).toContainText(
    'without a cost',
  );
  await expect(page.locator('.client', { hasText: 'Little Harbour' })).toContainText(
    'worth a look',
  );
  await page.locator('.client', { hasText: 'North Shelf' }).getByRole('button').first().click();
  await expect(page.locator('.client-bar > b')).toHaveText('North Shelf');
  await expect(page.locator('.row').first()).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toContainText('clients need a look');
  await expect(page.locator('.client-bar')).toHaveCount(0);
});

test('every shown sum adds up to the cent, for every product and month', async ({ page }) => {
  await openSample(page, 'hollow-pine');
  for (const month of ['Aug', 'Oct', 'Nov']) {
    await page.locator('.convoy button', { hasText: month }).click();
    const list = page.getByRole('listbox');
    await list.press('Home');
    for (let i = 0; i < 3; i++) {
      const chosen = await list.locator('[aria-selected=true] .name b').textContent();
      await list.press('Enter');
      await expect(heading(page)).toContainText(chosen ?? '?', { ignoreCase: true });
      await expect(page.locator('.part.sum')).toBeVisible();
      // Open every kind, then add up the lines, the kinds and the whole.
      const closed = page.locator('.part.group[aria-expanded=false]');
      while ((await closed.count()) > 0) await closed.first().click();
      const cents = async (sel: string) =>
        (await page.locator(sel).allTextContents()).map((s) => Math.round(number(s) * 100));
      const sum = (list: number[]) => list.reduce((a, x) => a + x, 0);
      const [price] = await cents('.part.head .num');
      const [left] = await cents('.part.sum .num');
      expect((price ?? NaN) + sum(await cents('.part.one .num'))).toBe(left);
      expect((price ?? NaN) + sum(await cents('.part.group .num'))).toBe(left);
      await page.getByRole('button', { name: 'All products' }).click();
      await list.press('ArrowDown');
    }
  }
});

test('from the profit to the bank, and every payout to the penny', async ({ page }) => {
  await openSample(page, 'hollow-pine');
  await tab(page, 'Where the money is').click();
  const check = async () => {
    const all = (await page.locator('.fall li > .num').allTextContents()).map((s) =>
      Math.round(number(s) * 100),
    );
    const off = Math.abs(all.slice(0, -1).reduce((a, x) => a + x, 0) - (all.at(-1) ?? 0));
    expect(off).toBe(0);
  };
  await expect(page.locator('.fall li').first()).toBeVisible();
  if ((await page.locator('.fall > .small').count()) === 0) await check();
  await page.getByLabel('To makers, shippers and customs').fill('6,000');
  await page.getByLabel('For rent, help and other bills').fill('1170');
  await page.getByLabel('For rent, help and other bills').press('Tab');
  await expect(page.locator('.fall li').last()).toContainText(
    '$6,000.00 for goods and $1,170.00 for bills',
  );
  await tab(page, 'Books').click();
  await expect(heading(page)).toHaveText(/All \d+ payouts match to the penny/);
  await expect(page.locator('.page-say')).toContainText('Not one cent of them is without a place');
  await page.locator('.pays button').first().click();
  for (const t of await page.locator('.entries table').all()) {
    const side = async (n: number) =>
      (await t.locator(`td:nth-child(${n})`).allTextContents()).reduce(
        (a, x) => a + Math.round(number(x || '0') * 100),
        0,
      );
    expect(await side(2)).toBe(await side(3));
  }
  await expect(page.locator('.entries')).not.toContainText('not balanced');
});

test('a payout that isn’t there: no verdict, no comparison, no fee', async ({ page }) => {
  await openSample(page, 'quiet-fox');
  await page.locator('.convoy button', { hasText: 'Sep' }).click();
  await expect(heading(page)).toContainText('September so far');
  await expect(page.getByRole('note')).toContainText('A payout is missing');
  await expect(page.locator('.rows')).not.toContainText(/earns|loses|Makes|close to call/);
  await expect(page.getByRole('button', { name: /^Why/ })).toHaveCount(0);
  await page.getByRole('listbox').press('Enter');
  await expect(page.getByRole('note')).toContainText('A payout is missing');
  await expect(page.locator('.decide')).toHaveCount(0);
  await tab(page, 'Letter').click();
  await expect(page.locator('.letter')).toContainText('isn’t in our files');
  await expect(page.locator('.letter')).not.toContainText(
    'Here is where the difference comes from',
  );
  await tab(page, 'Books').click();
  await expect(heading(page)).toContainText('1 payout is missing');
});

test('an amount typed the European way is read the same everywhere, and a word is refused', async ({
  page,
}) => {
  await openSample(page, 'second-kettle');
  await tab(page, 'Files and costs').click();
  const cost = page.getByLabel(/^What one .* costs$/).first();
  await cost.fill('a lot');
  await expect(page.locator('.heard')).toContainText('can’t be read as an amount');
  await cost.fill('12,50');
  await expect(page.locator('.heard')).toContainText('$12.50');
  await cost.press('Tab');
  await expect(page.locator('.files-page')).toContainText('$12.50, typed by you');
  await tab(page, 'Where the money is').click();
  await page.getByLabel('For rent, help and other bills').fill('-5');
  await expect(page.locator('.heard')).toContainText('can’t be read');
});

test('bills nobody spoke of, a drop on the door, and one count for several bills', async ({
  page,
}) => {
  await page.goto('/desk/');
  // Dropped anywhere on the first page, not only on the button.
  const files = filesOf(0).map((f) => ({ name: f.name, text: f.buffer.toString('utf8') }));
  await page.evaluate((list) => {
    const d = new DataTransfer();
    for (const f of list) d.items.add(new File([f.text], f.name));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true }));
  }, files);
  await expect(heading(page)).toContainText('before your own bills', { timeout: 20_000 });
  await expect(page.getByRole('note')).toContainText('Do you pay rent, help or freight?');
  await tab(page, 'Letter').click();
  await expect(page.locator('.letter')).toContainText('Rent, help and freight aren’t taken off');
  await tab(page, 'Files and costs').click();
  await expect(heading(page)).toHaveText('What is still missing');
  for (const [name, much, when] of [
    ['Rent', '520', 'always'],
    ['Sea freight', '900', '2026-09'],
    ['sea freight', '1,100', '2026-10'],
  ] as const) {
    await page.getByLabel('What is it?').fill(name);
    await page.getByLabel('How much?').fill(much);
    await page.getByLabel('When?').selectOption(when);
    await page.getByRole('button', { name: 'Add it' }).click();
  }
  // The same bill in two months is one bill.
  await expect(page.locator('.file-list b', { hasText: /freight/i })).toHaveCount(1);
  await tab(page, 'Products').click();
  await expect(page.locator('.counting')).toHaveCount(0, { timeout: 20_000 });
  await expect(heading(page)).not.toContainText('before your own bills');
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('everything is where it belongs, with six months and with nine', async ({ page }) => {
  const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  for (const id of ['little-harbour', 'north-shelf']) {
    await openSample(page, id);
    const [months, find, list] = [
      await box('.convoy'),
      await box('.find input'),
      await box('.book'),
    ];
    expect(months.y + months.height).toBeLessThanOrEqual(find.y + 1);
    expect(find.y + find.height).toBeLessThanOrEqual(list.y + 1);
    await tab(page, 'Letter').click();
    await expect(page.locator('.letter h1')).toBeVisible();
    const [letter, side] = [await box('.letter'), await box('.letter-side')];
    expect(letter.x).toBeLessThan(60);
    expect(letter.width).toBeGreaterThan(side.width);
    expect(side.x).toBeGreaterThan(letter.x + letter.width);
  }
});

test('the same bill typed twice gives the same range twice', async ({ page }) => {
  const seen: string[] = [];
  for (let i = 0; i < 2; i++) {
    await page.goto('/desk/');
    await page.locator('input[type=file]').first().setInputFiles(filesOf(0));
    await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
    await tab(page, 'Files and costs').click();
    await page.getByLabel('What is it?').fill('Rent');
    await page.getByLabel('How much?').fill('520');
    await page.getByRole('button', { name: 'Add it' }).click();
    await tab(page, 'Products').click();
    await expect(page.locator('.counting')).toHaveCount(0, { timeout: 20_000 });
    await page.getByRole('listbox').press('Home');
    await page.waitForTimeout(300);
    seen.push((await page.locator('.detail').textContent()) ?? '');
  }
  expect(seen[0]).toBe(seen[1]);
});

test('a forgotten passphrase doesn’t lock anybody out', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/desk/');
  await page.locator('input[type=file]').first().setInputFiles(filesOf(0));
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
  await keepIt(page, 'Hollow Pine', true);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(page.locator('.notice')).toHaveCount(0);
  await page.goto('/desk/');
  await page.getByRole('button', { name: 'Use my files without opening them' }).click();
  await expect(page.locator('.door input[type=file]')).toBeAttached();
  await page.goto('/desk/');
  await page.getByRole('button', { name: 'I forgot it, start again' }).click();
  await page.getByRole('button', { name: 'Delete all of it' }).click();
  await expect(page.getByRole('heading', { name: /Start with one client/ })).toBeVisible();
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(1);
  // A new passphrase works, and deleting the last client takes the lock away as well.
  await page.locator('input[type=file]').first().setInputFiles(filesOf(3));
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
  await keepIt(page, 'Quiet Fox', true);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(page.locator('.notice')).toHaveCount(0);
  await page.getByRole('button', { name: 'All clients' }).click();
  await page.getByRole('button', { name: 'Delete Quiet Fox' }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.locator('.client')).toHaveCount(0);
  await page.goto('/desk/');
  await expect(page.getByRole('heading', { name: /Start with one client/ })).toBeVisible();
});

test('try a price, write the decision down, and find it again', async ({ page }) => {
  await openSample(page, 'hollow-pine');
  await page.getByRole('listbox').press('Enter');
  const slider = page.locator('.on-water input[type=range]');
  await slider.focus();
  for (let i = 0; i < 5; i++) await slider.press('PageUp');
  await expect(page.locator('.decide')).toContainText('if as many are sold as now');
  // The same price can be typed, and stands beside keeping and dropping.
  await page.getByLabel('Try a price').fill('27.5');
  await expect(page.locator('.compare')).toContainText('At $27.50');
  await expect(page.locator('.compare')).toContainText('Without it');
  await page.getByRole('button', { name: 'I’ll do this, write it down' }).click();
  await expect(page.locator('.written li')).toContainText('Price from $24.99 to');
  await expect(page.locator('.written .backs i')).toHaveCount(3);
  await page.getByRole('button', { name: 'Drop it' }).click();
  await expect(page.locator('.decide')).toContainText('would still have to be paid');
  await expect(page.locator('.decide')).toContainText(
    'aren’t tax, accounting or investment advice',
  );
});

test('the letter as a file: the same figures, no script, nothing to load', async ({ page }) => {
  await openSample(page, 'little-harbour');
  await tab(page, 'Letter').click();
  await expect(heading(page)).toContainText(/You made \$[\d,]+ in October/);
  await page
    .getByLabel('Something in your own words')
    .fill('We talked about <the bells> & the lantern.');
  await page.getByRole('button', { name: 'Write it down' }).click();
  await page.getByLabel('Your agency').fill('North Quay');
  await page.getByLabel('Share of the profit').fill('12.5');
  await page.getByRole('button', { name: 'We agreed on this' }).click();
  await expect(page.locator('.terms')).toContainText(
    'North Quay is paid 12.5% of the profit of Little Harbour',
  );
  await expect(page.locator('.fee')).toContainText('12.5% of it');
  // Every bill is taken off unless somebody says otherwise, so the fee sees the same month.
  await expect(page.locator('.fee')).not.toContainText('doesn’t name');
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save it as a page' }).click(),
  ]);
  await expect(page.locator('.letter-side')).toContainText(`Saved in your downloads as`);
  const text = readFileSync(await d.path(), 'utf8');
  expect(text).not.toMatch(/<script|<link|src=|https?:\/\/|undefined|NaN/);
  expect(text).toContain('&lt;the bells&gt; &amp; the lantern');
  const shown = (await heading(page).textContent())?.match(/\$[\d,]+/)?.[0] ?? '?';
  expect(text).toContain(shown);
  expect(text).toContain('12.5% of it');
});

test('two clients in one browser: locked, apart, and gone when deleted', async ({ page }) => {
  test.setTimeout(120_000);
  const sent: string[] = [];
  page.on('request', (r) => {
    if (!/\/assets\/|\/fonts\/|\/desk\/|mark\.svg|^blob:/.test(r.url())) sent.push(r.url());
  });
  await page.goto('/desk/');
  // The first client: files, then a passphrase.
  await page.locator('input[type=file]').first().setInputFiles(filesOf(0));
  await expect(page.locator('.detail h2')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Keep it on this computer' }).click();
  await page.getByLabel('Name of the client').fill('Hollow Pine');
  await page.getByLabel('A passphrase').fill('short');
  await page.getByLabel('The same again').fill('short');
  await expect(page.getByRole('button', { name: 'Keep it', exact: true })).toBeDisabled();
  await page.getByLabel('A passphrase').fill(PASS);
  await page.getByLabel('The same again').fill(PASS);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(page.locator('.notice')).toHaveCount(0);
  await tab(page, 'Files and costs').click();
  await expect(page.locator('.page-say')).toContainText(`${filesOf(0).length} files`);
  await tab(page, 'Products').click();
  const before = await heading(page).textContent();

  // A file of another shop is noticed, and can be taken out again.
  const stranger = filesOf(3).find((f) => f.name.startsWith('settlement-2026-09'))!;
  await page
    .locator('.client-bar input[type=file]')
    .setInputFiles({ ...stranger, name: 'other.txt' });
  await expect(page.getByRole('alert')).toContainText('Is this really Hollow Pine?');
  await page.getByRole('button', { name: 'Take it out again' }).click();
  await expect(heading(page)).toHaveText(before ?? '', { timeout: 20_000 });
  // The same file twice is counted once.
  await page.locator('.client-bar input[type=file]').setInputFiles(filesOf(0)[2]!);
  await expect(page.locator('.problem')).toContainText('Nothing was counted twice');

  // The second client.
  await page.getByRole('button', { name: 'All clients' }).click();
  await page.getByRole('button', { name: 'Add a client' }).click();
  await page.getByLabel('What is this client called?').fill('Quiet Fox');
  await page.locator('.slip input[type=file]').setInputFiles(filesOf(3));
  await expect(page.locator('.detail h2')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.rows')).not.toContainText('Lunch box');
  await page.getByRole('button', { name: 'Keep it on this computer' }).click();
  await expect(page.getByLabel(/passphrase/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(page.locator('.notice')).toHaveCount(0);

  // What lies on the disk says nothing without the passphrase.
  const raw = await page.evaluate(async () => {
    const wait = <T>(r: IDBRequest<T>) =>
      new Promise<T>(
        (ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))),
      );
    let all = '';
    const text = async (x: unknown): Promise<string> => {
      if (x instanceof ArrayBuffer) return new TextDecoder('latin1').decode(x);
      if (ArrayBuffer.isView(x)) return new TextDecoder('latin1').decode(x as Uint8Array);
      if (x && typeof x === 'object')
        return (
          await Promise.all(Object.entries(x).map(async ([k, v]) => k + (await text(v))))
        ).join(' ');
      return String(x);
    };
    const names = (await indexedDB.databases()).map((d) => d.name ?? '');
    for (const n of names) {
      const db = await wait(indexedDB.open(n));
      for (const s of db.objectStoreNames) {
        const store = db.transaction(s).objectStore(s);
        all +=
          (await text(await wait(store.getAll()))) + (await text(await wait(store.getAllKeys())));
      }
      db.close();
    }
    return { all, names, local: JSON.stringify(localStorage) };
  });
  expect(raw.names).toHaveLength(3);
  expect(raw.all.length).toBeGreaterThan(50_000);
  expect(raw.all + raw.names.join() + raw.local).not.toMatch(
    /Hollow|Quiet Fox|LUNCHBOX|HELMET|settlement/i,
  );

  // After closing the browser window everything is locked.
  await page.goto('/desk/');
  await expect(page.getByRole('heading', { name: 'Your clients are locked' })).toBeVisible();
  await page.getByLabel('Passphrase').fill('something else entirely');
  await page.getByRole('button', { name: 'Open them' }).click();
  await expect(page.getByRole('alert')).toContainText('That isn’t the passphrase');
  await page.getByLabel('Passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Open them' }).click();
  await expect(page.locator('.client')).toHaveCount(2);
  await page.locator('.client', { hasText: 'Hollow Pine' }).getByRole('button').first().click();
  await expect(heading(page)).toHaveText(before ?? '', { timeout: 20_000 });

  // Deleting takes the files and the key, and leaves the other client alone.
  await page.getByRole('button', { name: 'All clients' }).click();
  await page.getByRole('button', { name: 'Delete Hollow Pine' }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.locator('.client')).toHaveCount(1);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(2);
  await page.locator('.client', { hasText: 'Quiet Fox' }).getByRole('button').first().click();
  await expect(page.locator('.detail h2')).toBeVisible({ timeout: 20_000 });
  expect(sent).toEqual([]);
});

test('switching fast never shows one client under the name of another', async ({ page }) => {
  await page.goto('/desk/');
  await page.getByRole('button', { name: 'Look around in a sample agency' }).click();
  await expect(page.locator('.client')).toHaveCount(6, { timeout: 40_000 });
  await expect(page.getByRole('status')).toHaveCount(0);
  const goods: Record<string, RegExp> = {
    'Hollow Pine': /Lunch box|Teapot|Camping mug/,
    'Quiet Fox': /helmet|bottle|rope/i,
    'Little Harbour': /Bird house|Bike bell|lantern/,
  };
  const names = Object.keys(goods);
  for (let i = 0; i < 9; i++) {
    const name = names[i % 3]!;
    // Two at once: the first is still loading when the second is asked for.
    await page.evaluate(
      ([a, b]) => {
        const find = (n: string) =>
          [...document.querySelectorAll<HTMLElement>('.client-open')].find((e) =>
            e.textContent?.includes(n),
          );
        const [x, y] = [find(a!), find(b!)];
        x?.click();
        y?.click();
      },
      [names[(i + 1) % 3]!, name],
    );
    await expect(page.locator('.row').first()).toBeVisible({ timeout: 20_000 });
    const shown = (await page.locator('.client-bar > b').textContent()) ?? '';
    for (const r of await page.locator('.row .name b').allTextContents())
      expect(r).toMatch(goods[shown]!);
    await page.getByRole('button', { name: 'All clients' }).click();
  }
});

const keepIt = async (page: Page, name: string, first: boolean) => {
  await page.getByRole('button', { name: 'Keep it on this computer' }).click();
  await page.getByLabel('Name of the client').fill(name);
  if (first) {
    await page.getByLabel('A passphrase').fill(PASS);
    await page.getByLabel('The same again').fill(PASS);
  }
};
const unlock = async (page: Page) => {
  await page.goto('/desk/');
  await page.getByLabel('Passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Open them' }).click();
};

test('attacks that once worked: a double click, a race, a broken file, lost words', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/desk/');
  await page.locator('input[type=file]').first().setInputFiles(filesOf(0));
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
  // Two clicks on the first "Keep it" made two vaults, and one key was lost for ever.
  await keepIt(page, 'Hollow Pine', true);
  await page.getByRole('button', { name: 'Keep it', exact: true }).dblclick();
  await expect(page.locator('.notice')).toHaveCount(0);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(2);

  // Keeping one client while opening another put the first name over the second figures.
  await page.getByRole('button', { name: 'All clients' }).click();
  await page.getByRole('button', { name: 'Add a client' }).click();
  await page.locator('.slip input[type=file]').setInputFiles(filesOf(3));
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
  await keepIt(page, 'Quiet Fox', false);
  await page.getByRole('button', { name: 'Keep it', exact: true }).click();
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLElement>('.client-bar .link')][0]?.click();
  });
  await page.locator('.client', { hasText: 'Hollow Pine' }).getByRole('button').first().click();
  await expect(page.locator('.row').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page.locator('.client-bar > b')).toHaveText('Hollow Pine');
  await expect(page.locator('.rows')).toContainText('Lunch box');
  await expect(page.locator('.rows')).not.toContainText(/helmet|rope/i);

  // A damaged Excel file kept the client from ever opening again.
  await page.locator('.client-bar input[type=file]').setInputFiles({
    name: 'costs.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(2000, 7)]),
  });
  await expect(page.locator('.problem')).toContainText('needs a look');
  // Three bills one after the other: the second used to disappear.
  await tab(page, 'Files and costs').click();
  for (const n of ['One', 'Two', 'Three']) {
    await page.getByLabel('What is it?').fill(n);
    await page.getByLabel('How much?').fill('100');
    await page.getByRole('button', { name: 'Add it' }).click();
  }
  // The address names no product, because browsers write addresses down.
  await tab(page, 'Products').click();
  await page.getByRole('listbox').press('Enter');
  expect(page.url()).not.toMatch(/lunch|teapot|mug/i);

  await unlock(page);
  await page.locator('.client', { hasText: 'Hollow Pine' }).getByRole('button').first().click();
  await expect(page.locator('.detail h2')).toBeAttached({ timeout: 20_000 });
  await tab(page, 'Files and costs').click();
  for (const n of ['One', 'Two', 'Three'])
    await expect(page.locator('.files-page')).toContainText(n);

  // A second tab can't open the same client, and locking here locks there.
  const other = await page.context().newPage();
  await unlock(other);
  await other.locator('.client', { hasText: 'Hollow Pine' }).getByRole('button').first().click();
  await expect(other.locator('.problem')).toContainText('open in another tab');
  await page.getByRole('button', { name: 'All clients' }).click();
  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(other.getByRole('heading', { name: 'Your clients are locked' })).toBeVisible();

  // Lock pressed while a client is being opened used to open it behind the lock.
  await page.getByLabel('Passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Open them' }).click();
  await expect(page.locator('.client')).toHaveCount(2);
  await page.evaluate(() => {
    const press = (t: string) =>
      [...document.querySelectorAll<HTMLElement>('button')]
        .find((e) => e.textContent?.includes(t))
        ?.click();
    press('Hollow Pine');
    press('Lock');
  });
  await page.waitForTimeout(3000);
  await expect(page.getByRole('heading', { name: 'Your clients are locked' })).toBeVisible();
  await expect(page.locator('.client-bar')).toHaveCount(0);
});

for (const [name, width, height] of [
  ['desktop', 1440, 900],
  ['small desktop', 1024, 768],
  ['tablet', 768, 1024],
  ['phone', 390, 844],
] as const)
  test(`the client screens are soft, accessible and inside the screen: ${name}`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const found: string[] = [];
    const look = async (state: string) => {
      await page.waitForTimeout(150);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const v of axe.violations)
        found.push(
          `${state}: ${v.id} ${v.nodes
            .slice(0, 3)
            .map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)
            .join(' | ')
            .slice(0, 400)}`,
        );
      for (const h of await hardShapes(page)) found.push(`${state}: ${h.where} ${h.why}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) found.push(`${state}: ${over} px wider than the screen`);
    };
    await page.goto('/desk/');
    await look('door');
    await openSample(page, 'second-kettle');
    for (const colours of ['dusk', 'dawn']) {
      await page.locator(`.looks button:has(.${colours})`).click();
      await tab(page, 'Products').click();
      await look(`${colours} products`);
      await page.getByRole('button', { name: /^Why/ }).click();
      await look(`${colours} why`);
      await page.getByRole('listbox').press('Enter');
      await expect(page.locator('.breakdown')).toBeVisible();
      await page.locator('button.part.one').first().click();
      await look(`${colours} product`);
      for (const t of [
        'Where the money is',
        'Worth a look',
        'Letter',
        'Books',
        'Files and costs',
      ]) {
        await tab(page, t).click();
        await expect(heading(page)).toBeVisible();
        if (t === 'Books') await page.locator('.pays button').first().click();
        if (t === 'Letter' && colours === 'dusk')
          await page.getByRole('button', { name: 'Write it down' }).click();
        await look(`${colours} ${t}`);
      }
    }
    await page.getByRole('button', { name: 'All clients' }).click();
    await look('clients');
    expect(found).toEqual([]);
  });
