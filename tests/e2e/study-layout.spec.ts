// Study screen layout (ADR 0092): the bottom bar (show answer, typed answer, "Bilemedim" /
// "Bildim" or "Devam") stays fully on screen for every study type, on a tall and a short phone;
// the question keeps its place when the answer shows; long words are not broken on a narrow
// phone; a double tap records no answer nobody meant; and every place of the three-place nav,
// the (+) Add sheet and the old addresses work.
import type { Page } from '@playwright/test';
import { addWord, dumpTables, expect, test } from './support/app.ts';
import { restoreSeed } from './support/restore.ts';

/** Make the first review card of each type due now (raw IndexedDB, before the app reads it). */
async function makeDue(page: Page, types: string[]) {
  await page.evaluate(async (wanted) => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('engapp');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('cards', 'readwrite');
    const store = tx.objectStore('cards');
    const all: Record<string, unknown>[] = await new Promise(
      (res) => (store.getAll().onsuccess = (e) => res((e.target as IDBRequest).result)),
    );
    const notes = new Set<unknown>();
    for (const type of wanted) {
      // One card per word a day (v0.5.3 B1): each type from a different word, so no card is held.
      const card = all.find(
        (c) => c.card_type === type && c.deleted_at === null && c.state === 2 && !notes.has(c.note_id),
      );
      if (!card) continue;
      notes.add(card.note_id);
      store.put({ ...card, due: Date.now() - 60_000, unlocked: true, suspended: false });
    }
    await new Promise((res) => (tx.oncomplete = res));
    db.close();
  }, types);
}

/** The bar's group sits wholly inside the viewport, below the card, and nothing scrolls sideways. */
async function barOnScreen(page: Page, label: string, name: 'Hatırladın mı?' | 'Sonuç') {
  const group = page.getByRole('group', { name, exact: true });
  await expect(group, label).toBeVisible();
  const vp = page.viewportSize()!;
  const box = (await group.boundingBox())!;
  expect(box.y, label).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, label).toBeLessThanOrEqual(vp.height);
  // Every button is tappable where it is drawn (nothing on top of it).
  const buttons = await group.getByRole('button').all();
  expect(buttons.length, label).toBeGreaterThanOrEqual(2);
  for (const button of buttons) {
    const b = (await button.boundingBox())!;
    expect(b.y + b.height, label).toBeLessThanOrEqual(vp.height);
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.textContent ?? null,
      [b.x + b.width / 2, b.y + b.height / 2],
    );
    expect(hit, `${label}: ${await button.textContent()}`).toBe(await button.textContent());
  }
  // The card's scrolling region ends where the bar begins (the bar never covers the card).
  const region = (await page.locator('[data-study-scroll]').boundingBox())!;
  expect(region.y + region.height, label).toBeLessThanOrEqual(box.y + 1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
    label,
  ).toBeLessThanOrEqual(vp.width);
  // The page itself does not scroll: the bar is fixed, the card scrolls inside the frame.
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    label,
  ).toBeLessThanOrEqual(1);
}

/** A tap within 400 ms of a new face is ignored on purpose (ADR 0092). */
const settle = (page: Page) => page.waitForTimeout(450);

for (const height of [844, 600]) {
  test(`study: the answer bar stays on screen at 390×${height} for word, production and cloze`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 390, height });
    await restoreSeed(page, 150);
    await makeDue(page, ['production', 'cloze']);

    await page.goto('/study?mode=word');
    const show = page.getByRole('button', { name: 'Cevabı göster', disabled: false });
    await expect(show).toBeInViewport({ ratio: 1 });
    await settle(page);
    await show.click();
    await barOnScreen(page, `word ${height}`, 'Hatırladın mı?');

    await page.goto('/study?mode=production');
    await expect(page.getByTestId('answer-input')).toBeInViewport({ ratio: 1 });
    await settle(page);
    await page.getByRole('button', { name: 'Bilmiyorum, göster' }).click();
    await barOnScreen(page, `production ${height}`, 'Sonuç');

    await page.goto('/study?mode=cloze');
    await expect(page.getByTestId('study-front')).toBeVisible();
    const choices = page.getByRole('group', { name: 'Seçenekler' }).getByRole('button');
    await expect(choices.first().or(page.getByTestId('answer-input'))).toBeVisible();
    await settle(page);
    // A tap on a choice checks it at once (v0.5.3 A3); "Kontrol et" is for typing only.
    if (await choices.count()) await choices.first().click();
    else {
      await page.getByTestId('answer-input').fill('x');
      await page.getByRole('button', { name: 'Kontrol et' }).click();
    }
    await barOnScreen(page, `cloze ${height}`, 'Sonuç');
  });
}

/** Where an element is drawn, once the page's enter animation is over. */
async function place(page: Page, locator: ReturnType<Page['locator']>) {
  await page.waitForTimeout(400);
  const b = (await locator.boundingBox())!;
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

const SENTENCE = 'The committee was reluctant to approve the budget.';

for (const [width, height] of [
  [360, 780],
  [390, 844],
] as const) {
  test(`study: word and sentence keep their place when the answer shows (${width}×${height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await addWord(page, { term: 'reluctant', meaning: 'isteksiz', sentence: SENTENCE });
    await page.goto('/study?mode=word');
    const front = page.getByTestId('study-front');
    const term = (side: typeof front) => side.locator('p[lang="en"]', { hasText: /^reluctant$/ });
    const sentence = (side: typeof front) => side.getByText(SENTENCE);
    const before = [await place(page, term(front)), await place(page, sentence(front))];
    await page.locator('body').press('Space');
    const back = page.getByTestId('study-back');
    await expect(back.getByTestId('answer-field')).toBeVisible();
    expect([await place(page, term(back)), await place(page, sentence(back))]).toEqual(before);
    // The meaning comes under them.
    const field = (await back.getByTestId('answer-field').boundingBox())!;
    expect(field.y).toBeGreaterThanOrEqual(before[1]!.y + before[1]!.height);
  });
}

/** Every word of the text is drawn on one line: none is broken in the middle. */
async function brokenWords(locator: ReturnType<Page['locator']>): Promise<string[]> {
  return locator.evaluate((el) => {
    const node = el.firstChild as Text;
    const out: string[] = [];
    for (const m of node.data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      if (lines.size !== 1 || el.scrollWidth > el.clientWidth) out.push(m[0]);
    }
    return out;
  });
}

// Unlike meanings: the interference guard holds look-alike new words back a day.
const LONG = [
  ['internationalisation', 'uluslararasılaştırma'],
  ['uncharacteristically', 'beklenmedik biçimde'],
  ['misunderstanding', 'yanlış anlama'],
] as const;

for (const width of [360, 390]) {
  test(`study: long words are not broken at ${width}px, front and back`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 780 });
    for (const [term, meaning] of LONG) await addWord(page, { term, meaning });
    const terms: string[] = LONG.map(([term]) => term);
    await page.goto('/study?mode=word');
    const seen: string[] = [];
    for (let i = 0; i < LONG.length; i++) {
      const front = page.getByTestId('study-front').locator('p[lang="en"]').first();
      await expect(front).toHaveText(new RegExp(`^(${terms.filter((w) => !seen.includes(w)).join('|')})$`));
      const term = (await front.textContent())!;
      seen.push(term);
      await page.evaluate(() => document.fonts.ready);
      expect(await brokenWords(front), `${term} front`).toEqual([]);
      await page.locator('body').press('Space');
      const back = page.getByTestId('study-back').locator('p[lang="en"]', { hasText: term }).first();
      expect(await brokenWords(back), `${term} back`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      // "Kolay": the word does not come back in this session.
      await page.locator('body').press('4');
    }
    expect([...seen].sort()).toEqual(terms.sort());
  });
}

test('study: a double tap on "Cevabı göster" or "Bildim" records nothing false', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await addWord(page, { term: 'thrive', meaning: 'gelişmek' });
  await addWord(page, { term: 'scarce', meaning: 'kıt' });
  await page.goto('/study?mode=word');
  const logs = async () => (await dumpTables(page, ['review_logs'])).review_logs!.length;
  const show = page.getByRole('button', { name: 'Cevabı göster', disabled: false });
  const knew = page.getByRole('button', { name: 'Bildim', exact: true });
  const progress = page.getByTestId('study-progress');

  for (let card = 0; card < 2; card++) {
    await expect(show).toBeVisible();
    await settle(page);
    // A point of "Cevabı göster" that "Bildim" takes over after the reveal.
    const s = (await show.boundingBox())!;
    const x = s.x + s.width * 0.75;
    const y = s.y + s.height / 2;
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await expect(knew).toBeVisible();
    const k = (await knew.boundingBox())!;
    const at = { x: k.x + k.width / 2, y: k.y + k.height / 2 };
    expect(
      await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest('button')?.textContent, [x, y]),
    ).toBe('Bildim');
    await expect(progress).toHaveText(`${card} / 2`);
    expect(await logs()).toBe(card);

    await settle(page);
    await page.mouse.click(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    await expect.poll(logs).toBe(card + 1);
    if (card === 0) {
      // The second tap neither opened nor answered the next card.
      await expect(show).toBeVisible();
      await expect(page.locator('[data-card-type]')).toHaveAttribute('data-flipped', 'false');
    }
  }
  // Nor did the last one press a button of the end screen.
  await expect(page.locator('#summary-title')).toBeVisible();
  await expect(page).toHaveURL(/\/study\?mode=word$/);
  expect(await logs()).toBe(2);
});

test('nav: every place, the (+) Add sheet and the old addresses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Ana gezinme' }).first();
  for (const [name, url, heading] of [
    ['Kelimeler', /\/decks$/, 'Kelimeler'],
    ['Oku', /\/oku$/, 'Oku'],
    ['Bugün', /\/$/, null],
  ] as const) {
    await nav.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    if (heading)
      await expect(
        page.getByRole('heading', { level: 1, name: heading, exact: true }),
      ).toBeVisible();
  }
  await expect(
    page
      .getByTestId('today-hero')
      .or(page.getByTestId('today-hero-done'))
      .or(page.getByRole('heading', { level: 1 }))
      .first(),
  ).toBeVisible();
  // Profil is the round button at the top, not a place of the bar.
  await page.getByTestId('nav-profile').click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Misafir', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Bugün', exact: true }).click();

  // (+): a sheet over the current screen, not a route; Escape closes it.
  await nav.getByRole('button', { name: 'Ekle' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  for (const [from, to] of [
    ['/review', /\/study\?mode=word$/],
    ['/review?mode=ahead', /\/study\?mode=ahead$/],
    ['/more', /\/study\/more$/],
    ['/stats', /\/progress$/],
    ['/stats?tab=rapor', /\/progress\?tab=rapor$/],
    ['/kelime-bankasi', /\/decks\?tab=bank$/],
    ['/library', /\/decks$/],
    ['/library?q=a&tab=ready', /\/decks\?q=a$/],
    ['/kitaplik', /\/oku$/],
    ['/kesfet', /\/oku$/],
    ['/kesfet?f=okuma', /\/oku$/],
    ['/kesfet?f=desteler', /\/decks\?tab=ready$/],
    ['/kesfet?f=kelimeler', /\/decks\?tab=bank$/],
    ['/decks?tab=discover', /\/decks\?tab=ready$/],
    ['/decks?tab=reading', /\/oku$/],
    ['/settings/profile', /\/settings\/ilgi-alanlari$/],
    ['/settings#veri', /\/settings\/veri(#veri)?$/],
  ] as const) {
    await page.goto(from);
    await expect(page, from).toHaveURL(to);
    await expect(page.getByRole('heading', { level: 1 }).first(), from).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bu ekran yüklenemedi' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Bir şeyler ters gitti' })).toHaveCount(0);
  }
});

for (const [label, width, height, scale] of [
  ['phone', 390, 844, 1],
  ['phone, large text', 360, 740, 1.6],
  ['desktop', 1280, 800, 1],
] as const) {
  test(`the suspend toast never lies on the answer buttons (${label})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (scale !== 1)
      await page.addInitScript((s) => {
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.fontSize = `${s * 100}%`;
        });
      }, scale);
    for (const term of ['brave', 'curb', 'scarce']) await addWord(page, { term, meaning: `anlam ${term}` });
    await page.goto('/study?mode=word');
    const show = page.getByRole('button', { name: 'Cevabı göster', disabled: false });
    await expect(show).toBeVisible();
    await page.getByRole('button', { name: 'Kart seçenekleri' }).click();
    await page.getByRole('menuitem', { name: 'Kartı askıya al' }).click();
    const toast = page.getByRole('listitem').filter({ hasText: 'Kart askıya alındı' });
    await expect(toast).toContainText("Kelimeler'den yeniden açabilirsin.");
    const clear = async (button: ReturnType<Page['getByRole']>) => {
      await expect
        .poll(async () => {
          const t = (await toast.boundingBox())!;
          const b = (await button.boundingBox())!;
          return t.y + t.height <= b.y;
        })
        .toBe(true);
    };
    await expect(show).toBeVisible();
    await clear(show);
    await page.locator('body').press('Space');
    const knew = page.getByRole('button', { name: 'Bildim', exact: true });
    await expect(knew).toBeVisible();
    await clear(knew);
  });
}
