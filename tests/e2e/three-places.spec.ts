// The three places (ADR 0092, replaces the five of ADR 0057), as the user sees them on a phone:
// the tab bar Bugün · Kelimeler · Oku and the (+), Profil as the round button at their top, and
// where Keşfet's content lives now (texts in Oku, ready decks and words in Kelimeler), the old
// addresses, İlerleme at the top of Profil, and axe on all of them in both themes.
// With SHOTS_DIR=<dir> it also writes screenshots there.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { addWord, expect, test, WORDS } from './support/app.ts';
import { SUPABASE_URL } from './support/backend.ts';

const PHONE = { width: 390, height: 844 };
const SHOTS = process.env.SHOTS_DIR;

let seq = 0;
const bankRow = (lemma: string, cefr: string, pos: string, meaning: string, zipf: number) => ({
  lemma_norm: lemma,
  pos,
  lemma,
  cefr,
  list_source: 'cefrj',
  zipf,
  lexicon_term_id: null,
  senses: [
    {
      meaning_tr: meaning,
      example_en: `She talked about the ${lemma} again.`,
      example_tr: `Yine ${meaning} hakkında konuştu.`,
      sense_id: null,
    },
  ],
  retired: false,
  server_seq: ++seq,
});

const BANK = [
  bankRow('persuade', 'B1', 'verb', 'ikna etmek', 4.4),
  bankRow('recommend', 'B1', 'verb', 'tavsiye etmek', 4.6),
  bankRow('arrange', 'B1', 'verb', 'düzenlemek', 4.3),
  bankRow('journey', 'B1', 'noun', 'yolculuk', 4.6),
  bankRow('opinion', 'B1', 'noun', 'görüş', 4.9),
  bankRow('festival', 'B1', 'noun', 'şenlik', 4.4),
  bankRow('generous', 'B1', 'adjective', 'cömert', 4.2),
  bankRow('gradually', 'B1', 'adverb', 'yavaş yavaş', 4.1),
  bankRow('borrow', 'A2', 'verb', 'ödünç almak', 4.5),
  bankRow('village', 'A2', 'noun', 'köy', 4.4),
  bankRow('reluctant', 'B2', 'adjective', 'isteksiz', 3.9),
];

async function serveBank(page: Page) {
  await page.route(`${SUPABASE_URL}/rest/v1/word_bank**`, async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const url = new URL(route.request().url());
    const after = Number((url.searchParams.get('server_seq') ?? 'gt.0').replace('gt.', ''));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(BANK.filter((r) => r.server_seq > after)),
    });
  });
}

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const graded = (n: number, level: string, topic: string, title: string) => ({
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
    { en: 'The train was late.', tr: 'Tren geç kaldı.', audio_key: null, p: 0 },
    { en: 'We waited at the station.', tr: 'İstasyonda bekledik.', audio_key: null, p: 0 },
  ],
  glosses: [],
});

async function axe(page: Page, name: string) {
  await page.waitForTimeout(300);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    name,
  ).toEqual([]);
}

async function shot(page: Page, name: string, full = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full });
}

const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Ana gezinme' }).last();

test('tab bar: Bugün · Kelimeler · Oku and the (+), Profil at their top, old addresses redirect', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  const bar = tabBar(page);
  await expect(bar.getByRole('listitem')).toHaveCount(3);
  await expect(bar.getByRole('link')).toHaveText(['Bugün', 'Kelimeler', 'Oku']);
  await expect(bar.getByRole('button', { name: 'Ekle' })).toBeVisible();
  await expect(bar.getByRole('link', { name: /İlerleme|Keşfet|Profil/ })).toHaveCount(0);

  for (const [path, tab] of [
    ['/', 'Bugün'],
    ['/oku', 'Oku'],
    ['/decks', 'Kelimeler'],
    ['/decks?tab=ready', 'Kelimeler'],
    ['/decks?tab=bank', 'Kelimeler'],
  ] as const) {
    await page.goto(path);
    await expect(tabBar(page).getByRole('link', { name: tab, exact: true }), path).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tabBar(page).locator('[aria-current="page"]'), path).toHaveCount(1);
    await expect(page.getByTestId('nav-profile'), path).toBeVisible();
  }
  // Profil and what is under it belong to no tab.
  await page.getByTestId('nav-profile').click();
  await expect(page).toHaveURL(/\/profile$/);
  for (const path of ['/profile', '/progress', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    await expect(tabBar(page).locator('[aria-current="page"]'), path).toHaveCount(0);
  }

  // Old addresses land in their new places.
  for (const [from, to] of [
    ['/kesfet', /\/oku$/],
    ['/kesfet?f=okuma', /\/oku$/],
    ['/kesfet?f=desteler', /\/decks\?tab=ready$/],
    ['/kesfet?f=kelimeler', /\/decks\?tab=bank$/],
    ['/kitaplik', /\/oku$/],
    ['/decks?tab=discover', /\/decks\?tab=ready$/],
    ['/decks?tab=reading', /\/oku$/],
    ['/kelime-bankasi', /\/decks\?tab=bank$/],
    ['/library', /\/decks$/],
  ] as const) {
    await page.goto(from);
    await expect(page, from).toHaveURL(to);
    await expect(page.getByRole('heading', { level: 1 }).first(), from).toBeVisible();
  }
});

test('Keşfet’s content now: texts in Oku, ready decks and words in Kelimeler, İlerleme atop Profil', async ({
  page,
  backend,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize(PHONE);
  await serveBank(page);
  backend.graded.push(
    graded(1, 'A2', 'travel', 'The Late Train'),
    graded(2, 'B1', 'science', 'Why the Sky Is Blue'),
    graded(3, 'B1', 'daily_life', 'A Quiet Sunday'),
  );
  for (const w of WORDS) await addWord(page, w);

  // Oku: the texts for the level, Metinlerim, and the whole library.
  await tabBar(page).getByRole('link', { name: 'Oku', exact: true }).click();
  await expect(page).toHaveURL(/\/oku$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Oku' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Seviyene uygun metinler' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Metinlerim' })).toBeVisible();
  await expect(page.getByText(/Yakında/)).toHaveCount(0);
  await shot(page, 'oku-light');
  await shot(page, 'oku-light-full', true);
  await page.getByTestId('library-all').click();
  const library = page.getByRole('list', { name: 'Metinler', exact: true });
  await expect(library.getByRole('listitem')).toHaveCount(3);
  // A text opens in the reader, without the tab bar.
  await library
    .getByRole('listitem')
    .filter({ hasText: 'The Late Train' })
    .getByRole('button')
    .click();
  await expect(page).toHaveURL(/\/oku\//);
  await expect(tabBar(page)).toBeHidden();
  await page.goto('/oku?kitaplik=1');
  await expect(page.getByTestId('read-continue')).toContainText('The Late Train');
  // Opened but not started (decision 0089): "Okumaya başla", and it stays in the library list.
  await expect(page.getByTestId('read-continue')).toContainText('Okumaya başla');
  await expect(library).toContainText('The Late Train');

  // Kelimeler: every ready-made deck, and the words of the bank.
  await tabBar(page).getByRole('link', { name: 'Kelimeler', exact: true }).click();
  await page.getByRole('button', { name: 'Hazır desteler', exact: true }).click();
  await expect(page).toHaveURL(/\/decks\?tab=ready$/);
  await expect(page.getByRole('link', { name: /^B1 kelimeleri/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /En çok kullanılan 100 kelime/ })).toBeVisible();
  await page.getByRole('button', { name: 'Banka', exact: true }).click();
  await expect(page).toHaveURL(/\/decks\?tab=bank$/);
  await expect(page.getByTestId('word-bank-row').first()).toBeVisible();

  // Profil opens with İlerleme; its row is the way to the full page.
  await page.getByTestId('nav-profile').click();
  const progress = page
    .getByRole('navigation', { name: 'Kısayollar' })
    .getByRole('listitem')
    .first()
    .getByRole('link');
  await expect(progress).toHaveText(/^İlerleme/);
  await shot(page, 'profil-ilerleme-light');
  await progress.click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByRole('heading', { level: 1, name: 'İlerleme' })).toBeVisible();
});

test('offline, nothing downloaded: a friendly note and a retry, never developer words', async ({
  page,
  backend,
}) => {
  await page.setViewportSize(PHONE);
  backend.offline = true;
  await page.route(`${SUPABASE_URL}/rest/v1/word_bank**`, (r) => r.abort('internetdisconnected'));
  for (const [path, title, retry] of [
    ['/oku', 'Kitaplık henüz boş', 'Yeniden dene'],
    ['/decks?tab=ready', 'Banka henüz indirilmedi', 'Tekrar dene'],
    ['/decks?tab=bank', 'Banka henüz indirilmedi', 'Tekrar dene'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title }), path).toBeVisible();
    await expect(page.getByRole('button', { name: retry }), path).toBeVisible();
    await expect(page.locator('main'), path).not.toContainText(/kurulum|backend|Yakında/i);
  }
});

test('Kelimeler: three views, each on one line', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/decks');
  await expect(page.getByRole('heading', { level: 1, name: 'Kelimeler' })).toBeVisible();
  // Pills (buttons with aria-pressed), the view kept in the URL.
  const views = page.getByRole('group', { name: 'Deste görünümü' }).getByRole('button');
  await expect(views).toHaveText(['Benim', 'Hazır desteler', 'Banka']);
  await expect(views.first()).toHaveAttribute('aria-pressed', 'true');
  for (const view of await views.all()) {
    const fits = await view.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top)));
      return { lines: lines.size, overflow: el.scrollWidth > el.clientWidth };
    });
    expect(fits, (await view.textContent())!).toEqual({ lines: 1, overflow: false });
  }
  // A new user is not offered theme grouping of zero words.
  await expect(page.getByText(/temalara ayır/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Diğer işlemler' })).toHaveCount(0);
  await shot(page, 'kelimeler-light');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`axe: Oku, Kelimeler (every view) and Profil at 390px, ${scheme}`, async ({
    page,
    backend,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(PHONE);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await serveBank(page);
    backend.graded.push(
      graded(1, 'A2', 'travel', 'The Late Train'),
      graded(2, 'B1', 'science', 'Why the Sky Is Blue'),
    );
    for (const w of WORDS) await addWord(page, w);
    for (const path of [
      '/oku',
      '/oku?kitaplik=1',
      '/decks',
      '/decks?tab=ready',
      '/decks?tab=bank',
      '/profile',
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      if (path === '/oku')
        await expect(page.getByRole('list', { name: 'Seviyene uygun metinler' })).toBeVisible();
      if (path === '/oku?kitaplik=1')
        await expect(page.getByRole('list', { name: 'Metinler', exact: true })).toBeVisible();
      if (path === '/decks')
        await expect(page.getByRole('list', { name: 'Kelimeler' })).toBeVisible();
      if (path === '/decks?tab=ready')
        await expect(page.getByRole('link', { name: /^B1 kelimeleri/ })).toBeVisible();
      if (path === '/decks?tab=bank')
        await expect(page.getByTestId('word-bank-row').first()).toBeVisible();
      await axe(page, `${path} ${scheme}`);
      if (scheme === 'dark' && path === '/oku') await shot(page, 'oku-dark');
    }
  });
}
