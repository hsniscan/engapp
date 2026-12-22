// v0.7 (decision 0095): "Cümle yapısı", a practice round of finding the parts of a sentence; the
// same colours on a study card; and "Türkçe ve renkleri hazırla", which sends card sentences only
// after a tap. 360 px wide.
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { buildBackup } from '../../src/domain/backup.ts';
import { applyRating, createScheduler, emptyFsrs } from '../../src/domain/fsrs.ts';
import { encodeHlc } from '../../src/domain/hlc.ts';
import { storedParts } from '../../src/domain/sentenceAnalysis.ts';
import { placeParts } from '../../src/domain/sentenceParts.ts';
import type { Card, Note, ReviewLog, Sense } from '../../src/domain/types.ts';
import { dumpTables, expect, test } from './support/app.ts';
import { FakeBackend, SUPABASE_URL } from './support/backend.ts';
import { buildSeedBackup } from './support/seed.ts';

const SHOTS = process.env.SHOTS_DIR;
type Role = 'v' | 's' | 'o' | 'y' | 'z';
interface Row {
  term: string;
  en: string;
  tr: string;
  parts: [role: Role, en: string, tr?: string][];
}
const ROWS: Row[] = [
  { term: 'fog', en: 'One morning a small boat appeared through the fog.', tr: 'Bir sabah sisin içinden küçük bir tekne göründü.', parts: [['z', 'One morning', 'Bir sabah'], ['s', 'a small boat', 'küçük bir tekne'], ['v', 'appeared', 'göründü'], ['y', 'through the fog', 'sisin içinden']] },
  { term: 'heavy', en: 'Thomas quietly opened the heavy door.', tr: 'Thomas ağır kapıyı sessizce açtı.', parts: [['s', 'Thomas', 'Thomas'], ['z', 'quietly', 'sessizce'], ['v', 'opened', 'açtı'], ['o', 'the heavy door', 'ağır kapıyı']] },
  { term: 'notebook', en: 'She was carrying an old notebook.', tr: 'Eski bir defter taşıyordu.', parts: [['s', 'She'], ['v', 'was carrying', 'taşıyordu'], ['o', 'an old notebook', 'Eski bir defter']] },
];
const partsOf = (r: Row) =>
  placeParts(r.en, r.tr, r.parts.map(([role, en, tr]) => ({ role, en: [en], tr: tr ? [tr] : [] })))!;
const ASKED: Role[] = ['v', 's', 'o', 'y', 'z'];
const QUESTION: Record<Role, string> = {
  v: 'Yüklem hangisi?',
  s: 'Özne hangisi?',
  o: 'Nesne hangisi?',
  y: 'Yer ve yön hangisi?',
  z: 'Zaman ve durum hangisi?',
};

/** Three words answered once an hour ago, due again now. `turkish`: with Turkish and parts. */
async function backup(turkish: boolean, now = Date.now()) {
  const scheduler = createScheduler({ request_retention: 0.9, fsrs_params: null });
  const created = now - 2 * 3_600_000;
  const t = now - 3_600_000;
  const hlc = (ms: number) => encodeHlc({ ms, counter: 0, node: 'seed' });
  const base = (id: string) => ({ id, user_id: null, created_at: created, updated_at: created, deleted_at: null, hlc: hlc(created) });
  const notes: Note[] = [];
  const senses: Sense[] = [];
  const cards: Card[] = [];
  const logs: ReviewLog[] = [];
  ROWS.forEach((r, i) => {
    const w = r.term;
    const at = r.en.indexOf(w);
    notes.push({ ...base(`n-${w}`), term: w, term_norm: w, term_type: 'word', lexicon_term_id: null, ipa: null, tags: [], possible_duplicate: false, level_override: null });
    senses.push({ ...base(`s-${w}`), note_id: `n-${w}`, sense_no: 1, lexicon_sense_id: null, pos: null, gloss_en: null, meaning_tr: 'anlam', meaning_tr_override: null, source_sentence: r.en, source_sentence_tr: turkish ? r.tr : null, source_sentence_parts: turkish ? storedParts(r.en, r.tr, partsOf(r)) : null, span: [at, at + w.length], source_id: null });
    const f = applyRating(scheduler, { id: `c-${w}`, ...emptyFsrs(created) }, 3, t + i);
    cards.push({ ...base(`c-${w}`), ...f, updated_at: t + i, hlc: hlc(t + i), note_id: `n-${w}`, sense_id: null, card_type: 'recognition', suspended: false, unlocked: true });
    logs.push({ id: `log-${w}`, user_id: null, card_id: `c-${w}`, rating: 3, reviewed_at: t + i, duration_ms: 4000, device_id: 'seed', undo_of: null, shown_sense_id: null, created_at: t + i, hlc: hlc(t + i) });
  });
  const settings = (await buildSeedBackup(3, now)).tables.settings[0]!;
  return buildBackup({ notes, senses, cards, review_logs: logs, sources: [], settings: [settings] }, { exported_at: now, device_id: 'seed' });
}

async function restore(page: Page, file: unknown) {
  await page.goto('/settings/veri');
  await expect(page.getByText('Henüz yedek alınmadı')).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Geri yükle' }).click();
  await (await chooser).setFiles({ name: 'cumle.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole('dialog', { name: 'Yedeği geri yükle' }).getByRole('button', { name: 'Üzerine yaz' }).click();
  await expect(page.getByText('Geri yükleme tamamlandı', { exact: true })).toBeVisible({ timeout: 60_000 });
}

async function check(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
      `${name} ${colorScheme}`,
    ).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
}

/** The sentence on the screen now (the order of a round is shuffled). */
async function shown(page: Page): Promise<Row> {
  const text = await page.getByTestId('pick-sentence').innerText();
  return ROWS.find((r) => text.startsWith(r.en.split(' ')[0]!))!;
}
/** The last word of the row's part with this role. */
const wordOf = (r: Row, role: Role) => r.parts.find((p) => p[0] === role)![1].split(' ').at(-1)!;
/** Taps like a person: not within the moment after the screen changed (tapGuard). */
async function tapWord(page: Page, word: string) {
  await page.waitForTimeout(450);
  await page.getByTestId('pick-sentence').getByRole('button', { name: word, exact: true }).click();
}

/** Where every visible letter under `box` stands. */
const lettersOf = (box: Locator) =>
  box.evaluate((el) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const out: number[][] = [];
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      if (n.parentElement!.closest('.sr-only')) continue;
      for (let i = 0; i < n.length; i++) {
        if (!n.data[i]!.trim()) continue;
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const r = range.getBoundingClientRect();
        out.push([r.left, r.top]);
      }
    }
    return out;
  });

test.use({ viewport: { width: 360, height: 780 } });

test('a round: found by tap and by key, shown after two misses, shown at once; nothing is stored', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await restore(page, await backup(true));
  const before = await dumpTables(page, ['review_logs', 'practice_logs', 'cards']);
  await page.goto('/study/more');
  await page.getByRole('list', { name: 'Başka türlü çalış' }).getByRole('link', { name: /^Cümle yapısı/ }).click();
  await expect(page).toHaveURL(/\/study\/cumle$/);
  await expect(page).toHaveTitle('Cümle yapısı · Engapp');
  const question = page.getByTestId('parts-question');
  const sentence = page.getByTestId('pick-sentence');
  const next = page.getByRole('button', { name: 'Sonraki cümle' });
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 / 3 cümle');

  // 1: every part by tapping a word of it.
  let row = await shown(page);
  await expect(sentence.locator('[data-role]')).toHaveCount(0);
  await check(page, 'cumle-soru');
  let found = 0;
  const asked = await lettersOf(sentence);
  for (const role of ASKED.filter((x) => row.parts.some((p) => p[0] === x))) {
    await expect(question).toContainText(QUESTION[role]);
    await tapWord(page, wordOf(row, role));
    if (++found < row.parts.length) await expect(sentence.locator('[data-role]')).toHaveCount(found);
  }
  await expect(page.getByTestId('sentence-tr')).toContainText(row.parts.find((p) => p[2])![2]!);
  await expect(page.getByTestId('sentence-tr').locator('[data-role="v"]')).toBeVisible();
  // Solved: no letter of the English sentence has moved.
  const answered = await lettersOf(page.getByTestId('sentence-pair').locator('p').first());
  expect(answered.length).toBe(asked.length);
  for (const [k, [x, y]] of asked.entries()) {
    // Sideways a coloured run ends the kerning across its edge: up to 1.2 px was measured, and the
    // exact value depends on the machine's font renderer. 2 px is still not visible; a word that
    // moved to another line shows in the next line's check.
    expect(Math.abs(answered[k]![0]! - x!)).toBeLessThanOrEqual(2);
    expect(Math.abs(answered[k]![1]! - y!)).toBeLessThanOrEqual(1);
  }
  await check(page, 'cumle-cozuldu');
  await next.click();

  // 2: the keyboard; the yüklem is missed twice and shown.
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  row = await shown(page);
  await sentence.getByRole('button').first().focus();
  const words = await sentence.getByRole('button').allInnerTexts();
  const go = async (word: string) => {
    await page.keyboard.press('Home');
    for (let i = 0; i < words.indexOf(word); i++) await page.keyboard.press('ArrowRight');
    await expect(sentence.getByRole('button', { name: word, exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await go(wordOf(row, 's'));
  await expect(question).toContainText('Bu parça özne. Bir daha dene.');
  await expect(sentence.locator('[data-role]')).toHaveCount(0);
  await check(page, 'cumle-ipucu');
  await go(wordOf(row, 's'));
  await expect(question).toContainText('Yüklem renklendi.');
  await expect(sentence.locator('[data-role="v"]')).toHaveCount(1);
  for (const role of ASKED.slice(1).filter((x) => row.parts.some((p) => p[0] === x))) {
    await expect(question).toContainText(QUESTION[role]);
    await go(wordOf(row, role));
  }
  await expect(next).toBeFocused();
  await page.waitForTimeout(450);
  await page.keyboard.press('Enter');
  await expect(sentence.getByRole('button').first()).toBeFocused();

  // 3: only looking.
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Hepsini göster' }).click();
  await expect(page.getByTestId('sentence-tr')).toBeVisible();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Bitir' }).click();
  await expect(page.locator('#summary-title')).toHaveText(/^Bu tur\s+bitti$/);
  await expect(page.locator('#summary-title')).toBeFocused();
  await expect(page.getByTestId('summary-words')).toHaveText("3 cümlenin 1'ini ilk denemede buldun.");
  await expect(page.getByTestId('summary-hardest')).toHaveText('En çok yüklemde zorlandın.');
  await check(page, 'cumle-bitti');
  // 160 % text: the last line is under the buttons at first, and scrolls clear of them.
  await page.evaluate(() => (document.documentElement.style.fontSize = '160%'));
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const quiet = (await page.getByTestId('summary-quiet').boundingBox())!;
  const finish = (await page.getByRole('link', { name: 'Bitir' }).boundingBox())!;
  expect(quiet.y).toBeGreaterThanOrEqual(0);
  expect(quiet.y + quiet.height).toBeLessThanOrEqual(finish.y);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-cumle-bitti-160.png` });
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  expect(await dumpTables(page, ['review_logs', 'practice_logs', 'cards'])).toEqual(before);
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Bir tur daha' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
});

test('no sentences yet: one plain screen with one way on', async ({ page, context }) => {
  await page.goto('/study/cumle');
  await expect(page.getByTestId('parts-empty')).toContainText('Hazır cümle yok');
  await expect(page.getByTestId('parts-empty').getByRole('link')).toHaveText('Giriş yap');
  await check(page, 'cumle-bos');
  await context.setOffline(true);
  await expect(page.getByTestId('parts-empty').getByRole('button')).toHaveText('Tekrar dene');
  await context.setOffline(false);
});

test('study card: the colours are off, come on in place and go again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await restore(page, await backup(true));
  await page.goto('/study?mode=word');
  await expect(page.getByTestId('study-front')).toBeVisible();
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Cevabı göster' }).click();
  const back = page.getByTestId('study-back');
  const toggle = back.getByRole('button', { name: 'Cümle yapısı' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(back.locator('[data-role]')).toHaveCount(0);
  const letters = () => lettersOf(back);
  const plain = await letters();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(back.locator('[lang="en"] [data-role="v"]')).toHaveCount(1);
  await expect(back.locator('[lang="tr"] [data-role="v"]')).toHaveCount(1);
  const coloured = await letters();
  expect(coloured.length).toBe(plain.length);
  // No line breaks anew; sideways at most the kerning before a full stop.
  const moved = (axis: 0 | 1) => Math.max(...plain.map((p, i) => Math.abs(p[axis]! - coloured[i]![axis]!)));
  expect(moved(1)).toBeLessThanOrEqual(1);
  expect(moved(0)).toBeLessThanOrEqual(3);
  await check(page, 'kart-renkli');
  await toggle.click();
  await expect(back.locator('[data-role]')).toHaveCount(0);
});

/** ai-sentences: call number `limitAt` meets the day's limit; the bodies are kept. */
async function mockSentences(context: BrowserContext, limitAt: number) {
  const calls: Record<string, unknown>[] = [];
  await context.route(`${SUPABASE_URL}/functions/v1/ai-sentences`, async (route) => {
    const headers = { 'access-control-allow-origin': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const body = route.request().postDataJSON() as { sentences: { i: number; en: string }[] };
    calls.push(body);
    if (calls.length === limitAt)
      return route.fulfill({ status: 429, contentType: 'application/json', headers, body: JSON.stringify({ error: { code: 'daily_limit', message: 'limit' } }) });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers,
      body: JSON.stringify({
        prompt_version: 'sentences-v1',
        model: 'test',
        usage: null,
        sentences: body.sentences.map(({ i, en }) => {
          const r = ROWS.find((x) => x.en === en)!;
          return { i, tr: r.tr, parts: partsOf(r) };
        }),
      }),
    });
  });
  return calls;
}

test('"Türkçe ve renkleri hazırla": told first, sent after the tap, honest at the limit', async ({ page, context, backend }) => {
  void backend;
  await FakeBackend.signIn(context);
  const calls = await mockSentences(context, 1);
  await restore(page, await backup(false));
  await page.goto('/decks');
  const note = page.getByTestId('missing-tr-note');
  await expect(note.getByRole('heading')).toHaveText('3 cümlenin Türkçesi yok');
  await expect(note).toContainText('yapay zekâ servisine gönderilir');
  await check(page, 'eksik-not');
  expect(calls).toEqual([]);

  await note.getByRole('button', { name: 'Türkçe ve renkleri hazırla' }).click();
  await expect(note).toContainText('Bugünkü sınır doldu. Yarın devam edebilirsin.');
  await expect(note.getByRole('button', { name: 'Devam et' })).toHaveCount(0);
  await check(page, 'eksik-sinir');

  // Another day (a fresh start of the app): the note was closed, the menu still has it.
  await note.getByRole('button', { name: 'Kapat' }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Diğer işlemler' }).click();
  await page.getByRole('menuitem', { name: 'Türkçe ve renkleri hazırla' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading')).toHaveText('Türkçe ve renkler');
  await expect(sheet).toContainText('3 cümlenin Türkçesi yok.');
  await expect(note).toHaveCount(0);
  await check(page, 'eksik-pencere');
  await sheet.getByRole('button', { name: 'Türkçe ve renkleri hazırla' }).click();
  await expect(sheet.getByRole('heading')).toHaveText('Bütün cümleler hazır');
  await expect(sheet).toContainText('Hepsi tamamlandı.');
  // Sentences and nothing about the user, the word or the card.
  expect(calls).toHaveLength(2);
  expect(Object.keys(calls[1]!).sort()).toEqual(['kind', 'sentences']);
  const sent = calls[1]!.sentences as Record<string, unknown>[];
  expect(sent.map((s) => s.en).sort()).toEqual(ROWS.map((r) => r.en).sort());
  for (const s of sent) expect(Object.keys(s).sort()).toEqual(['en', 'i']);
  // The sentences are ready for "Cümle yapısı".
  await page.goto('/study/cumle');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 / 3 cümle');
});
