/**
 * Accessibility (axe, WCAG 2.2 AA) of every screen with realistic data, phone and desktop,
 * light and dark. With SCREENSHOTS=1 it also writes docs/screenshots/q-<route>-<w>-<theme>.png
 * (the visual QA sweep): `SCREENSHOTS=1 pnpm e2e a11y`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, reviewAll, test } from './support/app.ts';
import { restoreSeed } from './support/restore.ts';
import type { Page } from '@playwright/test';

const SHOTS = !!process.env.SCREENSHOTS;

async function check(page: Page, name: string, tag: string) {
  await page.waitForTimeout(400); // page enter animation, fonts
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.nodes.map((n) => `${n.target.join(' ')} ${n.html.slice(0, 160)} ${n.failureSummary ?? ''}`).join(' | ')}`,
  );
  expect(summary, `${name} ${tag}`).toEqual([]);
  if (SHOTS) {
    // Grow the viewport to the page so fixed bars sit where a user sees them (fullPage
    // screenshots would paint them mid-page).
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `docs/screenshots/q-${name}-${tag}.png` });
    await page.setViewportSize(size);
  }
}

for (const width of [360, 1280]) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${width}-${scheme}`;
    test(`axe: every screen at ${width}px, ${scheme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: width < 768 ? 780 : 860 });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await restoreSeed(page, 150);

      await page.goto('/');
      await expect(page.getByTestId('start-study')).toBeVisible();
      await check(page, 'home', tag);

      await page.goto('/review');
      await expect(
        page.getByRole('button', { name: 'Cevabı göster', disabled: false }),
      ).toBeVisible();
      await check(page, 'review-front', tag);
      await page.locator('body').press('Space');
      await expect(page.getByRole('group', { name: 'Hatırladın mı?' })).toBeVisible();
      await check(page, 'review-back', tag);
      // Stage and level live in the card menu (ADR 0092): the menu, then "Kelime bilgisi".
      await page.getByRole('button', { name: 'Kart seçenekleri' }).click();
      await expect(page.getByRole('menuitem', { name: 'Kelime bilgisi' })).toBeVisible();
      await page.getByRole('menuitem', { name: 'Kelime bilgisi' }).click();
      await expect(page.getByTestId('card-info')).toBeVisible();
      await expect(page.getByTestId('card-stage')).toBeVisible();
      await check(page, 'card-info', tag);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('card-info')).toBeHidden();

      // Redesign: the study-type picker, and an Üretim and a Boşluk doldurma card (front and
      // result) when the seed has one due.
      await page.goto('/study');
      await expect(page.getByTestId('study-start').or(page.getByTestId('study-more'))).toBeVisible();
      await check(page, 'study-modes', tag);
      for (const mode of ['production', 'cloze'] as const) {
        await page.goto(`/study?mode=${mode}`);
        const front = page.getByTestId('study-front');
        const empty = page.getByRole('heading', { level: 2 });
        await expect(front.or(empty).first()).toBeVisible();
        if (!(await front.isVisible())) continue;
        await check(page, `study-${mode}`, tag);
        // A tap within 400 ms of a new card is ignored on purpose (ADR 0092).
        await page.waitForTimeout(450);
        if (mode === 'production')
          await page.getByRole('button', { name: 'Bilmiyorum, göster' }).click();
        else {
          const choices = page.getByRole('group', { name: 'Seçenekler' }).getByRole('button');
          // A tap on a choice checks it at once (v0.5.3 A3); "Kontrol et" is for typing only.
          if (await choices.count()) await choices.first().click();
          else {
            await page.getByTestId('answer-input').fill('x');
            await page.getByRole('button', { name: 'Kontrol et' }).click();
          }
        }
        await expect(page.getByTestId('rating-continue')).toBeVisible();
        await check(page, `study-${mode}-result`, tag);
      }

      // The end of a session: the night block.
      await page.goto('/study?mode=word');
      await reviewAll(page, '3');
      await expect(page.locator('#summary-title')).toBeVisible();
      await check(page, 'session-end', tag);
      await page.goto('/');
      await expect(page.getByTestId('today-hero-done').or(page.getByTestId('today-hero-waiting'))).toBeVisible();
      await check(page, 'home-after-study', tag);

      // v0.5.1: /add is "Kelime ekle"; ?tab=paste|pdf is "Metin ekle" with two tabs.
      await page.goto('/add');
      await expect(page.getByRole('heading', { level: 1, name: 'Kelime ekle' })).toBeVisible();
      await check(page, 'add-manual', tag);
      for (const [tab, label] of [
        ['paste', 'Metin yapıştır'],
        ['pdf', 'PDF'],
      ] as const) {
        await page.goto(`/add?tab=${tab}`);
        await expect(page.getByRole('tab', { name: label, selected: true })).toBeVisible();
        await check(page, `add-${tab}`, tag);
      }
      await page.goto('/');
      await page
        .getByRole('navigation', { name: 'Ana gezinme' })
        .getByRole('button', { name: 'Ekle' })
        .first()
        .click();
      await expect(page.getByTestId('add-word-input')).toBeVisible();
      await check(page, 'add-sheet', tag);
      await page.getByTestId('add-other-ways').click();
      await expect(page.getByTestId('add-way-backup')).toBeVisible();
      await check(page, 'add-sheet-other-ways', tag);
      await page.keyboard.press('Escape');
      await page.goto('/metin-olustur');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await check(page, 'compose', tag);
      await page.goto('/import/csv');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await check(page, 'word-list', tag);

      // Kelimeler → Benim: the word list, a word's sheet, a selection with the bulk bar.
      await page.goto('/decks');
      const words = page.getByRole('list', { name: 'Kelimeler' });
      await expect(words).toBeVisible();
      await check(page, 'library', tag);
      // Note details, with the "Seviye" section.
      await words.getByRole('listitem').first().getByRole('button').first().click();
      await expect(page.getByTestId('level-section')).toBeVisible();
      await page.getByTestId('level-section').scrollIntoViewIfNeeded();
      await check(page, 'note-detail', tag);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('level-section')).toBeHidden();
      // Selected state: the bulk bar must not cover anything that can be tapped. Checkboxes
      // show only after "Kelime seç" (ADR 0092).
      await expect(page.getByRole('checkbox', { name: /kelimesini seç$/ })).toHaveCount(0);
      await page.getByRole('button', { name: 'Diğer işlemler' }).click();
      await page.getByRole('menuitem', { name: 'Kelime seç' }).click();
      const rows = page.getByRole('checkbox', { name: /kelimesini seç$/ });
      await rows.first().check();
      await rows.nth(1).check();
      await expect(
        page.getByRole('region', { name: 'Seçili kelimeler için işlemler' }),
      ).toContainText('2 kelime seçili');
      // Keyboard focus on a row under the floating bar scrolls it into the clear.
      await rows.nth(4).focus();
      const [bar, box] = await Promise.all([
        page.getByRole('region', { name: 'Seçili kelimeler için işlemler' }).boundingBox(),
        rows.nth(4).boundingBox(),
      ]);
      if (width < 768) expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
      // The floating bar rests over whichever row sits under it; axe reports a checkbox cut in half
      // by it as too small. Move the list so that row is fully under the bar.
      await page.evaluate(() => window.scrollTo(0, 30));
      await check(page, 'library-selected', tag);
      await page.getByRole('button', { name: 'Bitti', exact: true }).click();
      await expect(page.getByRole('checkbox', { name: /kelimesini seç$/ })).toHaveCount(0);
      // "Süz ve sırala".
      await page.getByRole('button', { name: /^Süz ve sırala($|,)/ }).click();
      await expect(page.getByRole('dialog', { name: 'Süz ve sırala' })).toBeVisible();
      await check(page, 'library-filter', tag);
      await page.keyboard.press('Escape');
      // The other two views, and Oku.
      await page.goto('/decks?tab=ready');
      await expect(page.getByRole('button', { name: 'Hazır desteler', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await check(page, 'decks-ready', tag);
      await page.goto('/decks?tab=bank');
      await expect(page.getByRole('button', { name: 'Banka', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await check(page, 'decks-bank', tag);
      await page.goto('/oku');
      await expect(page.getByRole('heading', { level: 1, name: 'Oku', exact: true })).toBeVisible();
      await check(page, 'read', tag);

      await page.goto('/progress');
      await expect(
        page.getByRole('heading', { name: 'İlerleme', level: 1, exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('region', { name: 'Öğrendiğin kelimeler' })).toBeVisible();
      await check(page, 'progress', tag);
      await page.goto('/progress?tab=gelisim');
      await expect(
        page.getByRole('region', { name: 'En zayıf noktan' }),
      ).toBeVisible();
      await check(page, 'stats-progress', tag);

      await page.goto('/more');
      await expect(
        page.getByRole('heading', { name: 'Biraz daha çalış', level: 1, exact: true }),
      ).toBeVisible();
      await check(page, 'more', tag);
      await page.getByRole('button', { name: 'Pratiğe başla' }).click();
      await expect(page.getByText('Pratik: takvimin değişmez')).toBeVisible();
      await check(page, 'practice-front', tag);
      await page.locator('body').press('Space');
      await expect(page.getByRole('group', { name: 'Bildin mi?' })).toBeVisible();
      await check(page, 'practice-back', tag);

      await page.goto('/settings');
      await expect(
        page.getByRole('heading', { name: 'Ayarlar', level: 1, exact: true }),
      ).toBeVisible();
      await check(page, 'settings', tag);
      await page.goto('/settings/calisma');
      await expect(
        page.getByRole('heading', { name: 'Çalışma', level: 1, exact: true }),
      ).toBeVisible();
      await check(page, 'settings-study', tag);
      await page.goto('/profile');
      await expect(page.getByRole('navigation', { name: 'Kısayollar' })).toBeVisible();
      await check(page, 'profile', tag);

      await page.goto('/settings/kaynaklar');
      await expect(
        page.getByRole('heading', { name: 'Kaynaklar', level: 1, exact: true }),
      ).toBeVisible();
      await check(page, 'sources', tag);
      await page.goto('/settings/ilgi-alanlari');
      const pick = page.getByRole('region', { name: 'İlgi alanların' });
      await pick.getByRole('button', { name: 'Teknoloji' }).click();
      await pick.getByRole('button', { name: 'Bilim' }).click();
      await pick.getByRole('button', { name: 'Seyahat' }).click();
      await page.getByRole('button', { name: 'Seyahat konusunu kapat' }).click();
      await expect(page.getByRole('region', { name: 'Kapalı konular' })).toBeVisible();
      await page.getByText('Nasıl hesaplanır?').click();
      await check(page, 'profile', tag);

      // Level test: intro, a word, a meaning question, the result; the known words.
      await page.goto('/level-test');
      await expect(
        page.getByRole('button', { name: 'Teste başla', disabled: false }),
      ).toBeVisible();
      await check(page, 'level-intro', tag);
      await page.getByRole('button', { name: 'Teste başla' }).click();
      await expect(page.getByTestId('level-word')).toBeVisible();
      await check(page, 'level-word', tag);
      const result = page.getByTestId('level-result');
      let meaningChecked = false;
      for (let i = 0; i < 90; i++) {
        const q = page.getByTestId('level-question');
        await expect(q.or(result)).toBeVisible();
        if (await result.isVisible()) break;
        const step = await q.getAttribute('data-step');
        if ((await q.getAttribute('data-kind')) === 'meaning') {
          if (!meaningChecked) await check(page, 'level-meaning', tag);
          meaningChecked = true;
          await page.getByRole('button', { name: 'Emin değilim' }).click();
        } else {
          await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
        }
        await expect(
          page.locator(`[data-testid="level-question"][data-step="${step}"]`),
        ).toHaveCount(0);
      }
      await expect(result).toBeVisible();
      await check(page, 'level-result', tag);
      await page.goto('/settings/bilinen-kelimeler');
      await expect(
        page.getByRole('heading', { name: 'Bildiğim kelimeler', level: 1, exact: true }),
      ).toBeVisible();
      await check(page, 'known-words', tag);
    });
  }
}
