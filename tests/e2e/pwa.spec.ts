import { addWord, expect, test, WORDS } from './support/app.ts';

test.describe('PWA', () => {
  test.use({ serviceWorkers: 'allow' });

  test('service worker registers, precaches the app and the app reloads offline (every route)', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { scope: reg.scope, script: reg.active?.scriptURL ?? null };
    });
    expect(sw.scope).toMatch(/\/$/);
    expect(sw.script).toMatch(/\/sw\.js$/);
    await expect(
      page.getByText('Engapp artık internetsiz de çalışır', { exact: true }),
    ).toBeVisible();

    // Manifest: what installability needs.
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', lang: 'tr' });
    const sizes = (manifest.icons as { sizes: string; purpose: string }[]).map(
      (i) => `${i.sizes}:${i.purpose}`,
    );
    expect(sizes).toEqual(
      expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']),
    );
    // Long-press shortcuts (ADR 0064).
    expect((manifest.shortcuts as { url: string }[]).map((s) => s.url)).toEqual([
      '/study',
      '/add',
      '/oku',
    ]);

    await page.reload(); // controlled from now on
    await addWord(page, WORDS[0]!);

    await context.setOffline(true);
    for (const [path, heading] of [
      ['/library', 'Kelimeler'],
      ['/decks', 'Kelimeler'],
      ['/decks?tab=ready', 'Kelimeler'],
      ['/decks?tab=bank', 'Kelimeler'],
      ['/kesfet', 'Oku'],
      ['/oku', 'Oku'],
      ['/add', 'Kelime ekle'],
      ['/progress', 'İlerleme'],
      ['/profile', 'Misafir'],
      ['/settings', 'Ayarlar'],
      ['/settings/calisma', 'Çalışma'],
      ['/more', 'Biraz daha çalış'],
      ['/study', 'Çalış'],
    ] as const) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { name: heading, level: 1, exact: true }),
      ).toBeVisible();
    }
    await page.goto('/');
    await expect(page.getByTestId('today-hero')).toBeVisible();
    await page.goto('/review');
    await expect(page).toHaveURL(/\/study\?mode=word$/);
    await expect(page.getByRole('button', { name: 'Cevabı göster' })).toBeEnabled();
    // Extra study works in airplane mode too: answer the card, then practice it.
    await page.locator('body').press('Space');
    await page.locator('body').press('4');
    await expect(page.locator('#summary-title')).toBeVisible();
    await page.goto('/practice?source=recent&size=10');
    await expect(page.getByRole('button', { name: 'Cevabı göster' })).toBeEnabled();
    await context.setOffline(false);
  });

  // Review 2026-11-26 #13: a web user stayed on an old version after tapping "Yenile".
  for (const controlled of [true, false]) {
    test(`"Yenile" activates the waiting new version and reloads onto it (${controlled ? 'controlled page' : 'first visit / hard reload'})`, async ({
      page,
    }) => {
      await page.goto('/');
      await page.evaluate(() => navigator.serviceWorker.ready);
      if (controlled) {
        await page.reload();
        await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      } else {
        // The first visit (or Ctrl+Shift+R): the worker is active but this page is not its client.
        expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
      }

      // A new version: the registration gets a new worker script that installs and waits
      // (registerType prompt). Registered here as another URL, so the preview server can serve it.
      await page.evaluate(() => navigator.serviceWorker.register('/sw.js?next-deploy', { scope: '/' }));
      const toastText = page.getByText('Yeni sürüm hazır — yenile', { exact: true });
      await expect(toastText).toBeVisible();
      // A controlled page keeps the new worker waiting; with no client the browser activates it
      // at once, and "Yenile" must still bring the page onto it (it used to do nothing).
      expect(
        await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting),
      ).toBe(controlled);

      const reloaded = page.waitForEvent('load', { timeout: 15_000 });
      await page.getByRole('button', { name: 'Yenile', exact: true }).click();
      await reloaded;
      // The new worker is active, controls the reloaded page and nothing waits any more.
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            return {
              waiting: !!reg?.waiting,
              controller: navigator.serviceWorker.controller?.scriptURL.endsWith('?next-deploy') ?? false,
            };
          }),
        )
        .toEqual({ waiting: false, controller: true });
      await expect(toastText).toBeHidden();
    });
  }
});

test('a screen whose code cannot be downloaded shows a friendly error inside the shell', async ({
  page,
}) => {
  await page.goto('/');
  await page.route(/\/assets\/DecksPage-.*\.js$/, (r) => r.abort('internetdisconnected'));
  await page.getByRole('link', { name: 'Kelimeler', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Bu ekran yüklenemedi', level: 2 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Ana gezinme' }).first()).toBeVisible();
  await page.unroute(/\/assets\/DecksPage-.*\.js$/);
  await page.getByRole('button', { name: 'Sayfayı yenile' }).click();
  await expect(page.getByRole('heading', { name: 'Kelimeler', level: 1, exact: true })).toBeVisible();
});
