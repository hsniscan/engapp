import { addWord, expect, reviewAll, test, WORDS } from './support/app.ts';

// Plan, "Uçtan uca": first open → add words by hand → full review with the keyboard → streak 1.
test('first open: add 3 words, review with the keyboard (Space, 1–4, Z), streak becomes 1', async ({
  page,
  backend,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();
  // The welcome button opens the Add sheet; "Kelime yaz" leads to the add form.
  await page.getByRole('button', { name: 'İlk kelimeni ekle' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ekle' });
  await sheet.getByTestId('add-other-ways').click();
  await sheet.getByTestId('add-way-word').click();
  await expect(page).toHaveURL(/\/add$/);

  for (const w of WORDS) await addWord(page, w);

  await page.getByRole('link', { name: 'Bugün', exact: true }).first().click();
  await expect(page.getByTestId('today-hero')).toBeVisible();
  await page.getByTestId('start-study').click();
  // ADR 0079: Bugün's button starts the daily word study (recognition cards).
  await expect(page).toHaveURL(/\/study\?mode=word$/);
  await expect(page.locator('[data-card-type]')).toHaveAttribute('data-card-type', 'recognition');

  // First card: answer, then undo with Z and answer again.
  await expect(page.getByRole('button', { name: 'Cevabı göster' })).toBeEnabled();
  // The word on the front (the level badge beside it may load a moment later).
  const card = page.getByTestId('study-front').locator('p[lang="en"]').first();
  const firstCard = await card.textContent();
  await page.locator('body').press('Space');
  await page.locator('body').press('1');
  await expect(page.getByRole('button', { name: 'Son cevabı geri al (Z)' })).toBeVisible();
  await page.locator('body').press('z');
  await expect(page.getByText('Son cevap geri alındı', { exact: true })).toBeVisible();
  await expect.poll(() => card.textContent()).toBe(firstCard);

  const answered = await reviewAll(page, '3');
  expect(answered).toBeGreaterThanOrEqual(WORDS.length);
  // Every word was answered "İyi": the learning steps come back later today, so "for now".
  await expect(page.locator('#summary-title')).toHaveText(/^Şimdilik\s+bu kadar$/);
  await expect(page.getByTestId('summary-words')).toHaveText('3 kelimenin hepsini hatırladın.');
  // Today joined the streak.
  await expect(page.getByTestId('summary-quiet')).toContainText('1 günlük seri');

  await page.goto('/');
  const streak = page.getByTestId('today-streak');
  await expect(streak).toContainText('1 günlük seri');
  await expect(streak).toContainText('devam ediyor');

  // A guest never talks to the backend.
  expect(backend.calls).toEqual([]);
});
