/**
 * Review 2026-11-26 #2, #6, #10: no route scrolls sideways on a phone, also with the largest
 * Android text size (root font 160 %), the tab-bar labels stay on screen, and the (+) is
 * visible on an add page in the light theme.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './support/app.ts';
import { restoreSeed } from './support/restore.ts';
import { referenceBankRows, serveWordBank } from './support/wordBankSeed.ts';

async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function largeText(page: Page) {
  await page.addInitScript(() => {
    // The root element may not exist yet; the app sets its own size later, without !important.
    const set = () => document.documentElement?.style.setProperty('font-size', '160%', 'important');
    set();
    document.addEventListener('DOMContentLoaded', set);
  });
}

test('İlerleme does not scroll sideways at 360 and 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await restoreSeed(page, 300);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/progress');
    await expect(page.getByRole('img', { name: /Önümüzdeki 30 günün/ })).toBeVisible();
    expect(await sideways(page), `/progress at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('main tabs at 160 % text: no sideways scroll, tab labels inside the screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await restoreSeed(page, 300);
  await largeText(page);
  const nav = page.getByRole('navigation', { name: 'Ana gezinme' });
  for (const url of [
    '/',
    '/decks',
    '/decks?tab=ready',
    '/decks?tab=bank',
    '/oku',
    '/study',
    '/progress',
    '/progress?tab=gelisim',
    '/profile',
    '/add',
  ]) {
    await page.goto(url);
    await expect(nav).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sideways(page), url).toBeLessThanOrEqual(0);
  }
  // Every label (and the (+)) is fully inside the viewport and inside the bar (nothing cut at
  // the bottom); Profil is the round button at the top of the three places (ADR 0092).
  for (const url of ['/', '/decks', '/oku']) {
    await page.goto(url);
    await expect(nav).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const bar = (await nav.boundingBox())!;
    for (const [label, item] of [
      ['Bugün', nav.getByText('Bugün', { exact: true })],
      ['Kelimeler', nav.getByText('Kelimeler', { exact: true })],
      ['Oku', nav.getByText('Oku', { exact: true })],
      ['Ekle', nav.getByRole('button', { name: 'Ekle', exact: true })],
    ] as const) {
      const box = (await item.boundingBox())!;
      expect(box.x, `${url} ${label}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${url} ${label}`).toBeLessThanOrEqual(360);
      expect(box.y + box.height, `${url} ${label}`).toBeLessThanOrEqual(bar.y + bar.height);
    }
    // The words stay on one line each: no label is cut inside its pill.
    for (const link of await nav.getByRole('link').all())
      expect(
        await link.evaluate((el) => el.scrollWidth - el.clientWidth),
        `${url} ${await link.textContent()}`,
      ).toBeLessThanOrEqual(0);
    const profile = (await page.getByTestId('nav-profile').boundingBox())!;
    expect(profile.x + profile.width, url).toBeLessThanOrEqual(360);
    expect(profile.width, url).toBeGreaterThanOrEqual(44);
  }
});

test('more pages at 160 % text: nothing off the side, long buttons included', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await serveWordBank(page, referenceBankRows());
  await restoreSeed(page, 120);
  await largeText(page);
  for (const [url, ready] of [
    ['/gizlilik', 'Gizlilik politikası'],
    ['/privacy', 'Privacy policy'],
    ['/hesap-sil', 'Hesabını ve verilerini sil'],
  ] as const) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible();
    expect(await sideways(page), url).toBeLessThanOrEqual(0);
  }
  await page.goto('/decks?tab=ready');
  await expect(page.getByRole('heading', { name: 'Seviyene göre' })).toBeVisible();
  expect(await sideways(page), 'ready').toBeLessThanOrEqual(0);
  await page.goto('/decks?tab=bank');
  await expect(page.getByRole('button', { name: /^Daha fazla göster/ })).toBeVisible();
  expect(await sideways(page), 'bank').toBeLessThanOrEqual(0);
});

test('selection bar at 160 % text: every action on screen, the last row stays reachable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await restoreSeed(page, 120);
  await largeText(page);
  await page.goto('/decks');
  await page.getByRole('button', { name: 'Diğer işlemler' }).click();
  await page.getByRole('menuitem', { name: 'Kelime seç' }).click();
  const list = page.getByRole('list', { name: 'Kelimeler' });
  const last = list.getByRole('checkbox').last();
  await list.getByRole('checkbox').first().click();
  const bar = page.getByRole('region', { name: 'Seçili kelimeler için işlemler' });
  const actions = bar.getByRole('button');
  await expect(actions).toHaveCount(5);
  for (const b of await actions.all()) {
    const box = (await b.boundingBox())!;
    expect(box.x, await b.innerText()).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  // On a short phone too, and before any scrolling, the whole bar is above the tab bar.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const nav = (await page.getByRole('navigation', { name: 'Ana gezinme' }).boundingBox())!;
  const top = (await bar.boundingBox())!;
  expect(top.y + top.height).toBeLessThanOrEqual(nav.y);
  await page.setViewportSize({ width: 360, height: 780 });
  // Scrolled to the end the bar rests under the list, not over its last checkbox.
  // (Rows off screen get their real height only when they come near: scroll until it settles.)
  await expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const box = (await last.boundingBox())!;
      return (await bar.boundingBox())!.y - (box.y + box.height);
    })
    .toBeGreaterThanOrEqual(0);
});

test('Esc closes the Add sheet and gives the focus back to the (+)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const plus = page.getByTestId('nav-add');
  await plus.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Ekle' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(plus).toBeFocused();
});

test('the (+) is visible on an add page in the light theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/add');
  const pill = page.getByTestId('nav-add');
  await expect(pill).toBeInViewport({ ratio: 1 });
  const [bg, fg] = await pill.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.color];
  });
  // Contrast of the icon on the pill: well above the 3:1 needed for a graphic.
  const lum = (c: string) => {
    const [r, g, b] = c
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [hi, lo] = [lum(bg), lum(fg)].sort((a, b) => b - a);
  expect((hi! + 0.05) / (lo! + 0.05)).toBeGreaterThan(3);
});
