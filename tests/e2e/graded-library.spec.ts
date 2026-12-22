import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { dumpTables, expect, test } from './support/app.ts';

// v0.5 graded library (decision 0047): a guest opens /kitaplik, the public catalogue comes down
// once, the level and topic filters narrow the list, every row has a coverage chip, and opening
// a text makes one reading row and caches its sentences for offline reading. v0.5.1: the text
// is on screen with its Turkish and recorded audio, and an opened text is listed once in Okuma.

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const text = (n: number, level: string, topic: string, title: string) => ({
  id: ID(n),
  level,
  topic,
  title,
  words: 180 + n,
  tokens: 170 + n,
  cov_level: 0.97,
  lemma_profile: { the: 20, train: 4, late: 3, station: 2, [`rare${n}`]: 1 },
  target_lemmas: ['station'],
  status: 'approved',
  server_seq: n,
  sentences: [
    { en: 'The train was late.', tr: 'Tren geç kaldı.', audio_key: 'en-US/aaa.mp3', p: 0 },
    { en: 'We waited at the station.', tr: 'İstasyonda bekledik.', audio_key: 'en-US/bbb.mp3', p: 0 },
  ],
  glosses: [],
});

/** "Bütün metinler" is closed until asked for (ADR 0092); whether it is open is in the address. */
async function openLibrary(page: Page) {
  await page.getByTestId('library-all').click();
  await expect(page.getByTestId('library-all')).toHaveAttribute('aria-expanded', 'true');
}

/** "Türkçe" in the reader's top bar turns the whole text in its place (decision 0095). */
async function toggleTurkish(page: Page) {
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
}

test('Okuma kitaplığı: catalogue, filters, coverage chip, open and cache', async ({ page, backend }) => {
  backend.graded.push(
    text(1, 'A2', 'travel', 'The Late Train'),
    text(2, 'B1', 'science', 'Why the Sky Is Blue'),
    text(3, 'B2', 'business', 'A Meeting That Went Well'),
  );
  // The library is part of Oku (ADR 0092); the old /kitaplik redirects there.
  await page.goto('/kitaplik');
  await expect(page).toHaveURL(/\/oku$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Oku' })).toBeVisible();
  await openLibrary(page);

  const list = page.getByRole('list', { name: 'Metinler', exact: true });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  // Easiest level first; one chip per text with the understood share and the fit.
  await expect(list.getByRole('listitem').first()).toContainText('The Late Train');
  await expect(list.getByTestId('coverage-chip')).toHaveCount(3);
  await expect(list.getByTestId('coverage-chip').first()).toHaveText(/^%\d+ anlaşılır · (Kolay|Uygun|Zor)$/);
  await expect(list.getByRole('listitem').first()).toContainText('A2 · Seyahat');

  // "Seviyene uygun" comes first: either suggestions or the note that none fits right now.
  await expect(page.getByRole('heading', { name: 'Seviyene uygun' })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Seviyene uygun metinler' }).or(page.getByText(/tam uyan metin yok/)),
  ).toBeVisible();

  // Filters: level, then topic; an empty combination offers to clear them.
  const levels = page.getByRole('group', { name: 'Seviye' });
  await levels.getByRole('button', { name: 'B1' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Why the Sky Is Blue');
  await page.getByRole('group', { name: 'Konu' }).getByRole('button', { name: 'İş İngilizcesi' }).click();
  await expect(page.getByText('Bu süzgeçlere uyan metin yok.')).toBeVisible();
  await page.getByRole('button', { name: 'Süzgeçleri temizle' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(3);

  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);

  // Only the public catalogue was asked for; nothing about the guest went out.
  // (Keşfet, where /kitaplik leads since v0.5.1, also pulls the public word bank.)
  expect([...new Set(backend.calls.map((c) => c.name))].filter((n) => n !== '/rest/v1/word_bank')).toEqual([
    '/rest/v1/graded_texts',
  ]);

  // Open: one reading row for the library text, the reader's address, the body on the device.
  await list.getByRole('button', { name: /^The Late Train/ }).click();
  await expect(page).toHaveURL(/\/oku\/[^/]+$/);
  // v0.5.1: the user sees the text itself (it opened empty in v0.5), its Turkish on request,
  // and "Dinleyerek oku" asks for the sentence's recorded clip.
  const reader = page.getByTestId('reader-text');
  await expect(reader).toContainText('The train was late. We waited at the station.');
  await expect(reader.getByText('station', { exact: true })).toBeVisible();
  await expect(page.getByText('Bu metnin içeriği henüz bu cihazda yok.')).toHaveCount(0);
  await toggleTurkish(page);
  await expect(reader).toHaveText('Tren geç kaldı. İstasyonda bekledik.');
  await page.getByTestId('reader-listen').click();
  await expect
    .poll(() => backend.calls.some((c) => c.name.endsWith('/storage/v1/object/public/tts/en-US/aaa.mp3')))
    .toBe(true);
  await page.getByTestId('reader-listen').click();
  await expect
    .poll(async () => (await dumpTables(page, ['graded_bodies'])).graded_bodies!.length)
    .toBe(1);
  const { texts, graded_bodies } = await dumpTables(page, ['texts', 'graded_bodies']);
  expect(texts).toEqual([
    expect.objectContaining({
      kind: 'graded',
      graded_id: ID(1),
      title: 'The Late Train',
      body: 'The train was late. We waited at the station.',
    }),
  ]);
  expect(graded_bodies![0]).toMatchObject({
    id: ID(1),
    sentences: [expect.objectContaining({ en: 'The train was late.', audio_key: 'en-US/aaa.mp3' }), expect.anything()],
  });

  // Back in Okuma offline: opened for a moment, not started, so it stays in the library list
  // (decision 0089), and opens from the device with the same reading row.
  backend.offline = true;
  await page.goto('/kitaplik');
  await openLibrary(page);
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByTestId('my-texts')).toHaveCount(0);
  await list.getByRole('button', { name: /^The Late Train/ }).click();
  await expect(page).toHaveURL(new RegExp(`/oku/${(texts![0] as { id: string }).id}$`));
  expect((await dumpTables(page, ['texts'])).texts).toHaveLength(1);
});

test('Okuma: an opened library text is listed once, with its progress, and a suggestion link opens it', async ({
  page,
  backend,
}) => {
  backend.graded.push(text(1, 'A2', 'travel', 'The Late Train'), text(2, 'B1', 'science', 'Why the Sky Is Blue'));
  // A link by library id (Bugün / Keşfet suggestions) opens the text and makes its reading row.
  await page.goto('/kitaplik');
  await openLibrary(page);
  await expect(page.getByRole('list', { name: 'Metinler', exact: true }).getByRole('listitem')).toHaveCount(2);
  await page.goto(`/oku/${ID(1)}`);
  await expect(page.getByTestId('reader-text')).toContainText('The train was late.');
  if (process.env.SCREENSHOTS_DIR) {
    // Pictures for the owner: the library text at phone width, light with the legend and the
    // Turkish, then dark.
    await page.setViewportSize({ width: 390, height: 844 });
    await toggleTurkish(page);
    await expect(page.getByTestId('reader-text')).toHaveText('Tren geç kaldı. İstasyonda bekledik.');
    await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/kitaplik-metni-turkcesi.png` });
    await toggleTurkish(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByTestId('reader-text').getByText('station', { exact: true }).click();
    await page.getByRole('dialog').getByText('Cümle', { exact: true }).click();
    await expect(page.getByTestId('sentence-tr')).toHaveText('İstasyonda bekledik.');
    await page.screenshot({ path: `${process.env.SCREENSHOTS_DIR}/kelime-sayfasi-koyu.png` });
    await page.keyboard.press('Escape');
    await page.emulateMedia({ colorScheme: 'light' });
  }
  await expect(page).not.toHaveURL(new RegExp(`/oku/${ID(1)}$`));
  // Opened for a moment but not started: it stays in the library and is not in Metinlerim
  // (decision 0089).
  await page.goto('/oku');
  await openLibrary(page);
  const library = page.getByRole('list', { name: 'Metinler', exact: true });
  await expect(library.getByRole('listitem')).toHaveCount(2);
  await expect(library).toContainText('The Late Train');
  await expect(page.getByTestId('my-texts')).toHaveCount(0);
});

test('Okuma: the full library (360 texts, A1 to C1) lists in pages, filters by A1 and works offline', async ({
  page,
  backend,
}) => {
  // v0.5.3 (decision 0073): the library plan, 8/8/8/7/5 texts per core topic on A1..C1.
  const topics = ['business', 'technology', 'daily_life', 'travel', 'science', 'health', 'sports', 'culture', 'history', 'news'];
  const perTopic: Record<string, number> = { A1: 8, A2: 8, B1: 8, B2: 7, C1: 5 };
  let n = 0;
  for (const [level, count] of Object.entries(perTopic))
    for (const topic of topics)
      for (let i = 0; i < count; i++) {
        n++;
        backend.graded.push(text(n, level, topic, `${level} text ${n}`));
      }
  expect(backend.graded).toHaveLength(360);

  await page.goto('/kitaplik');
  await openLibrary(page);
  const list = page.getByRole('list', { name: 'Metinler', exact: true });
  await expect(list.getByRole('listitem')).toHaveCount(30);
  await expect(page.getByRole('button', { name: 'Daha fazla göster (330)' })).toBeVisible();
  // The A1 shelf: its own level chip, and the easiest texts first.
  const levels = page.getByRole('group', { name: 'Seviye' });
  await expect(levels.getByRole('button', { name: 'A1' })).toBeVisible();
  await expect(list.getByRole('listitem').first()).toContainText('A1 text');
  await levels.getByRole('button', { name: 'A1' }).click();
  await expect(page.getByRole('button', { name: 'Daha fazla göster (50)' })).toBeVisible();

  // Offline after the first visit: the catalogue is on the device and the same list comes back.
  backend.offline = true;
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(30);
  await expect(page.getByRole('button', { name: 'Daha fazla göster (330)' })).toBeVisible();
  await page.getByRole('group', { name: 'Seviye' }).getByRole('button', { name: 'C1' }).click();
  await expect(page.getByRole('button', { name: 'Daha fazla göster (20)' })).toBeVisible();
});
