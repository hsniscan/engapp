// v0.5.1 Bugün shows the whole day (docs/decisions/0055-today-whole-day.md, 0092): the block
// counts the day's word study, the other modes are one line below it, a wrong typed answer goes
// on as Tekrar unless the learner says "Aslında bildim", the session counts cards (+n tekrar)
// and the summary names words, and a new user's Çalış page offers first steps.
import type { Page } from '@playwright/test';
import { addWord, dumpTables, expect, test, WORDS } from './support/app.ts';
import { restoreSeed } from './support/restore.ts';

const SHOTS = process.env.E2E_SHOTS_DIR;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * Kelime çalışma is done for today (its reviews moved a month ahead, its new cards suspended),
 * and one Üretim and one Boşluk card are due now. Raw IndexedDB, before the app reads it.
 */
async function wordDoneOthersWaiting(page: Page) {
  await page.evaluate(async () => {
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
    const later = Date.now() + 30 * 86_400_000;
    for (const card of all) {
      if (card.card_type !== 'recognition') continue;
      if (card.state === 0) store.put({ ...card, suspended: true });
      else store.put({ ...card, due: later });
    }
    const notes = new Set<unknown>();
    for (const type of ['production', 'cloze']) {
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
  });
}

test('Bugün: Kelime done → the day is done, Üretim waits under Ekstra çalışma; a wrong typed answer can be corrected', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await restoreSeed(page, 150);
  await wordDoneOthersWaiting(page);

  await page.goto('/');
  // ADR 0079: the daily study is Kelime çalışma alone, so the day is done; Üretim and Boşluk
  // are optional extra practice, one line under the block ("Başka türlü çalış").
  await expect(page.getByTestId('today-hero-done')).toBeVisible();
  await expect(page.getByTestId('today-hero')).toHaveCount(0);
  await expect(page.getByTestId('extra-study')).toBeVisible();
  await shot(page, 'bugun-hero');
  if (SHOTS) {
    await page.emulateMedia({ colorScheme: 'dark' });
    await shot(page, 'bugun-hero-dark');
    await page.emulateMedia({ colorScheme: 'light' });
  }

  // Üretim: a wrong typed answer goes on as Tekrar; "Aslında bildim" says otherwise (ADR 0092).
  const t0 = await page.evaluate(() => Date.now());
  // Üretim opens from its row under "Ekstra çalışma".
  await page.getByTestId('extra-study').click();
  await expect(page).toHaveURL(/\/study$/);
  await expect(page.getByTestId('study-mode-production')).toContainText(/\d+\s*kelime/);
  await expect(page.getByTestId('study-mode-cloze')).toContainText(/\d+\s*kelime/);
  await page.getByTestId('study-mode-production').click();
  await expect(page).toHaveURL(/\/study\?mode=production$/);
  const progress = page.getByTestId('study-progress');
  await expect(progress).toHaveText(/^0 \/ \d+/);
  const total = Number(/\/ (\d+)/.exec((await progress.textContent()) ?? '')?.[1]);
  const input = page.getByTestId('answer-input');
  await input.fill('zzzz');
  await input.press('Enter');
  await expect(page.getByTestId('rating-continue')).toHaveAttribute('data-rating', 'again');
  const actually = page.getByRole('button', { name: 'Aslında bildim', exact: true });
  await expect(actually).toBeVisible();
  await expect(page.getByText('Bu sefer olmadı')).toBeVisible(); // still on this card
  await expect(progress).toHaveText(/^0 \//);
  await shot(page, 'rating-correct');
  const logsBefore = (await dumpTables(page, ['review_logs'])).review_logs!.length;
  await page.waitForTimeout(450); // a tap right after the reveal is ignored (ADR 0092)
  await actually.click();
  // One card answered. The count of cards grows only when a card falls due meanwhile (the
  // seed's cards come due through the day; on a slow machine more of them), never with
  // learning steps: at most one more than the production cards that fell due during the test.
  await expect(progress).toHaveText(/^1 \/ \d+/);
  const after = Number(/\/ (\d+)/.exec((await progress.textContent()) ?? '')?.[1]);
  const t1 = await page.evaluate(() => Date.now());
  const { cards } = await dumpTables(page, ['cards']);
  const fellDue = (cards as { card_type: string; due: number }[]).filter(
    (c) => c.card_type === 'production' && c.due > t0 && c.due <= t1,
  ).length;
  expect(after - total).toBeLessThanOrEqual(fellDue + 1);
  // Exactly one answer was stored, as İyi.
  const { review_logs } = await dumpTables(page, ['review_logs']);
  expect(review_logs).toHaveLength(logsBefore + 1);
  const last = (review_logs as { rating: number; reviewed_at: number }[])
    .sort((a, b) => a.reviewed_at - b.reviewed_at)
    .at(-1)!;
  expect(last.rating).toBe(3);
});

test('a new user’s Çalış page shows first steps; a session counts cards and the summary words', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/study');
  const welcome = page.getByTestId('study-welcome');
  await expect(welcome).toContainText('Çalışacak kelimen yok');
  await expect(welcome.getByRole('link', { name: 'Hazır desteye göz at' })).toHaveAttribute(
    'href',
    '/decks?tab=ready',
  );
  await welcome.getByRole('button', { name: 'İlk kelimeni ekle' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  for (const w of WORDS) await addWord(page, w);
  await page.goto('/study?mode=word');
  const progress = page.getByTestId('study-progress');
  await expect(progress).toHaveText(/^0 \/ 3/);
  // Tekrar on the first card: one card done, its step comes back as "+1 tekrar".
  await page.waitForTimeout(450); // a tap right after a new card is ignored (ADR 0092)
  await page.getByRole('button', { name: 'Cevabı göster', disabled: false }).click();
  await page.locator('body').press('1');
  await expect(progress).toHaveText(/^1 \/ 3\s*\+1 tekrar/);

  const summary = page.locator('#summary-title');
  for (let n = 0; n < 20; n++) {
    const show = page.getByRole('button', { name: 'Cevabı göster', disabled: false });
    await expect(show.or(summary)).toBeVisible();
    if (await summary.isVisible()) break;
    await page.waitForTimeout(450);
    await show.click();
    await page.locator('body').press('4');
  }
  await expect(summary).toHaveText(/^Bugünlük\s+bu kadar$/);
  // Three words, one of them not known the first time.
  await expect(page.getByTestId('summary-words')).toHaveText("3 kelimenin 2'sini hatırladın.");
  // Every mode is done: one button home; no next-mode button.
  await expect(page.getByRole('link', { name: 'Bitir', exact: true })).toHaveAttribute('href', '/');
  await expect(page.getByTestId('summary-next')).toHaveCount(0);
  if (SHOTS) {
    await page.waitForTimeout(1500); // the summary fades in
    await shot(page, 'oturum-ozeti');
  }
});
