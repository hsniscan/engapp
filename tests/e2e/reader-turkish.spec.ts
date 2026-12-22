// v0.7 (decision 0095): "Türkçe" turns the text in its place, "Renkler" colours the parts of the
// sentences the same in both languages, and the word sheet shows the word's sentence. The user's
// own text goes to ai-sentences only after a tap, as sentences and nothing else.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { placeParts } from '../../src/domain/sentenceParts.ts';
import { expect, test } from './support/app.ts';
import { FakeBackend, SUPABASE_URL } from './support/backend.ts';

const SHOTS = process.env.SHOTS_DIR;
type Row = [en: string, tr: string, parts: [role: string, en: string, tr?: string][]];
const STORY: Row[] = [
  ['One morning a small boat appeared through the fog.', 'Bir sabah sisin içinden küçük bir tekne göründü.', [['z', 'One morning', 'Bir sabah'], ['s', 'a small boat', 'küçük bir tekne'], ['v', 'appeared', 'göründü'], ['y', 'through the fog', 'sisin içinden']]],
  ['A young girl stepped onto the rocks.', 'Genç bir kız kayalara adım attı.', [['s', 'A young girl', 'Genç bir kız'], ['v', 'stepped', 'adım attı'], ['y', 'onto the rocks', 'kayalara']]],
  ['She was carrying an old notebook.', 'Eski bir defter taşıyordu.', [['s', 'She'], ['v', 'was carrying', 'taşıyordu'], ['o', 'an old notebook', 'Eski bir defter']]],
  ['Thomas quietly opened the heavy door, and they talked until midnight.', 'Thomas ağır kapıyı sessizce açtı ve gece yarısına kadar konuştular.', [['s', 'Thomas', 'Thomas'], ['z', 'quietly', 'sessizce'], ['v', 'opened', 'açtı'], ['o', 'the heavy door', 'ağır kapıyı'], ['s', 'they'], ['v', 'talked', 'konuştular'], ['z', 'until midnight', 'gece yarısına kadar']]],
  ['I saw it.', 'Onu gördüm.', [['s', 'I'], ['v', 'saw', 'gördüm'], ['o', 'it', 'Onu']]],
];
const analysis = ([en, tr, parts]: Row) =>
  placeParts(en, tr, parts.map(([role, e, t]) => ({ role, en: [e], tr: t ? [t] : [] })));
const PARAGRAPHS = [STORY.slice(0, 2), STORY.slice(2)];
/** Fourteen paragraphs: long enough to be in the middle of. */
const LONG = Array.from({ length: 7 }, () => PARAGRAPHS.map((p) => p.map((s) => s[0]).join(' ')).join('\n\n')).join('\n\n');

async function axe(page: Page, name: string) {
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
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
}

/** axe from the top of the text: a sentence scrolled half under the bar counts as covered. */
async function axeFromTop(page: Page, name: string) {
  const y = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => window.scrollTo(0, 0));
  await axe(page, name);
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.waitForTimeout(100);
}

const noSideScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

async function paste(page: Page, title: string, body: string) {
  await page.goto('/add?tab=paste');
  await page.getByRole('textbox', { name: 'İngilizce metin' }).fill(body);
  await page.getByRole('textbox', { name: 'Başlık' }).fill(title);
  await page.getByRole('button', { name: 'Okuyucuda aç' }).click();
  await expect(page.getByTestId('reader-coverage')).toBeVisible();
}

/** The first sentence under the top bar and its height on the screen. */
const topSentence = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-reader-bar]')!.getBoundingClientRect().bottom + 8;
    const el = [...document.querySelectorAll('[data-s]')].find((e) => e.getBoundingClientRect().bottom > bar)!;
    return { s: el.getAttribute('data-s'), top: Math.round(el.getBoundingClientRect().top) };
  });
const heightOf = (page: Page, s: string | null) =>
  page.evaluate((id) => Math.round(document.getElementById(`reader-s-${id}`)!.getBoundingClientRect().top), s);

test.use({ viewport: { width: 360, height: 780 } });

test('own text: sent after the tap only, turned in place, coloured, sentence by sentence', async ({
  context,
  page,
  backend,
}) => {
  void backend;
  await FakeBackend.signIn(context);
  const calls: { kind: string; sentences: { i: number; en: string }[] }[] = [];
  await context.route(`${SUPABASE_URL}/functions/v1/ai-sentences`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const body = route.request().postDataJSON() as (typeof calls)[number];
    calls.push(body);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        prompt_version: 'sentences-v1',
        model: 'test',
        usage: null,
        sentences: body.sentences.map(({ i, en }) => {
          if (en === 'The Lighthouse') return { i, tr: 'Deniz Feneri', parts: null };
          const row = STORY.find((r) => r[0] === en)!;
          return { i, tr: row[1], parts: analysis(row) };
        }),
      }),
    });
  });
  await paste(page, 'The Lighthouse', LONG);
  const text = page.getByTestId('reader-text');
  await axe(page, 'okuyucu');
  await noSideScroll(page);
  expect(calls).toEqual([]);

  // In the middle of the text: the same sentence stays at the same height, there and back.
  await page.mouse.move(180, 400);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(300);
  const before = await topSentence(page);
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await expect(text).toContainText('Bir sabah sisin içinden küçük bir tekne göründü. Genç bir kız kayalara adım attı.');
  await expect(text).not.toContainText('One morning');
  await expect(page.getByTestId('analysis-note')).toHaveCount(0);
  expect(Math.abs((await heightOf(page, before.s)) - before.top)).toBeLessThanOrEqual(2);
  await axeFromTop(page, 'turkce');
  await noSideScroll(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deniz Feneri');
  // The title, the sentences and their places, nothing about the user or the source.
  expect(calls.length).toBe(1);
  expect(Object.keys(calls[0]!).sort()).toEqual(['kind', 'sentences']);
  expect(calls[0]!.sentences.map((s) => s.en).sort()).toEqual(['The Lighthouse', ...STORY.map((s) => s[0])].sort());
  for (const s of calls[0]!.sentences) expect(Object.keys(s).sort()).toEqual(['en', 'i']);

  const inTurkish = await topSentence(page);
  await page.getByRole('button', { name: 'Renkler', exact: true }).click();
  const legend = page.getByRole('dialog', { name: 'Cümle renkleri' });
  await expect(legend.getByRole('listitem')).toHaveCount(5);
  await axe(page, 'renkler-ne-anlatir');
  await legend.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(Math.abs((await heightOf(page, inTurkish.s)) - inTurkish.top)).toBeLessThanOrEqual(2);
  await expect(text.getByText('göründü').first()).toHaveAttribute('data-role', 'v');
  await axeFromTop(page, 'turkce-renkli');
  await noSideScroll(page);
  const coloured = await topSentence(page);
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await expect(text).toContainText('One morning');
  expect(Math.abs((await heightOf(page, coloured.s)) - coloured.top)).toBeLessThanOrEqual(2);
  await axeFromTop(page, 'ingilizce-renkli');
  await noSideScroll(page);
  // The full stop never starts a line of its own.
  const alone = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll('[data-testid="reader-text"] [data-s]')) {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let last: DOMRect | null = null;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (n.parentElement!.closest('.sr-only') || !n.textContent!.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        const boxes = r.getClientRects();
        if (/^[.,]/.test(n.textContent!) && last && boxes[0]!.top - last.top > 10) out.push(n.textContent!);
        last = boxes[boxes.length - 1]!;
      }
    }
    return out;
  });
  expect(alone).toEqual([]);

  // The word sheet: Kelime | Cümle, kept from word to word.
  await page.evaluate(() => window.scrollTo(0, 0));
  await text.getByText('fog', { exact: true }).first().click();
  await axe(page, 'kelime');
  await page.getByRole('dialog').getByText('Cümle', { exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Cümle' });
  await expect(sheet.getByTestId('sentence-tr')).toContainText('sisin içinden');
  await axe(page, 'cumle');
  await sheet.getByRole('button', { name: /^göründü ?, Yüklem$/ }).click();
  await expect(sheet.getByTestId('sentence-say')).toContainText('Yüklem: Ne yaptı, ne oldu?');
  await expect(sheet.getByRole('button', { pressed: true })).toHaveText(['appeared, Yüklem', 'göründü, Yüklem']);
  await axe(page, 'cumle-secili');
  // Every part is a 44 px target.
  const small = () =>
    sheet.getByRole('button').evaluateAll((els) =>
      els
        .filter((e) => e.hasAttribute('data-part'))
        .flatMap((e) => [...e.getClientRects()].map((r) => ({ t: e.textContent, w: r.width, h: r.height })))
        .filter((r) => r.h < 44 || r.w < 24),
    );
  expect(await small()).toEqual([]);
  await text.getByText('notebook', { exact: true }).first().click();
  await expect(sheet.getByTestId('sentence-tr')).toContainText('Eski bir defter');
  await sheet.getByRole('button', { name: /^She ?, Özne$/ }).click();
  await expect(sheet.getByTestId('sentence-say')).toHaveText(
    'Özne: Kim ya da ne? Türkçede söylenmiyor, eylemin ekinden anlaşılıyor.',
  );
  await text.getByText('saw', { exact: true }).first().click();
  await expect(sheet.getByTestId('sentence-tr')).toContainText('gördüm');
  expect(await small()).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cumle-kisa.png` });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls.length).toBe(1);

  // In Turkish a sentence opens the same view; the place read is kept over a reload.
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(2000);
  const left = await topSentence(page);
  const at = page.locator(`#reader-s-${Number(left.s) + 1}`);
  await at.click();
  await expect(page.getByRole('dialog', { name: 'Cümle' })).toBeVisible();
  await axe(page, 'turkce-cumle');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(1800);
  const last = await topSentence(page);
  await page.reload();
  await expect(page.getByTestId('reader-coverage')).toBeVisible();
  await expect(page.locator(`#reader-s-${last.s}`)).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Renkler', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Türkçe', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('library text for a guest: Turkish and colours without an account; listening goes on in both', async ({
  page,
  backend,
}) => {
  const id = '00000000-0000-4000-8000-000000000001';
  backend.graded.push({
    id, level: 'A2', topic: 'culture', title: 'The Lighthouse', words: 40, tokens: 40, cov_level: 0.97,
    lemma_profile: { boat: 1 }, target_lemmas: ['boat'], status: 'approved', server_seq: 1, glosses: [],
    sentences: STORY.map((r, i) => ({ en: r[0], tr: r[1], audio_key: null, p: i < 2 ? 0 : 1, parts: analysis(r) })),
  } as never);
  // A voice that never ends: the sentence being read stays the first one.
  await page.addInitScript(() => {
    const voice = { lang: 'en-US', name: 'Test', localService: true, default: true, voiceURI: 't' };
    Object.defineProperty(window, 'speechSynthesis', {
      value: { getVoices: () => [voice], speak: () => {}, cancel: () => {}, pause: () => {}, resume: () => {}, addEventListener: () => {}, removeEventListener: () => {}, speaking: false },
    });
  });
  await page.goto('/kitaplik');
  await page.getByTestId('library-all').click();
  await page.getByRole('button', { name: /^The Lighthouse/ }).first().click();
  const text = page.getByTestId('reader-text');
  await expect(text).toContainText('One morning');
  await page.getByRole('button', { name: 'Dinleyerek oku' }).click();
  await expect(page.locator('#reader-s-0')).toHaveClass(/bg-surface-sunken/);
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await expect(text).toContainText('Bir sabah sisin içinden');
  await expect(page.locator('#reader-s-0')).toHaveClass(/bg-surface-sunken/);
  await expect(page.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await page.getByRole('button', { name: 'Durdur' }).click();
  await page.getByRole('button', { name: 'Renkler', exact: true }).click();
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(text.locator('[data-role="v"]')).toHaveCount(6);
  await expect(page.getByTestId('analysis-note')).toHaveCount(0);
  // Finishing and its question work from the Turkish view.
  await page.getByTestId('reader-finish').click();
  await page.getByRole('button', { name: 'Uygundu' }).click();
  await expect(page.getByRole('button', { name: 'Uygundu' })).toHaveAttribute('aria-pressed', 'true');

  // Large text: the bar takes a second row, nothing leaves the screen.
  await page.evaluate(() => (document.documentElement.style.fontSize = '160%'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await noSideScroll(page);
  const bar = await page.locator('[data-reader-bar] button').evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.right > innerWidth).length,
  );
  expect(bar).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/buyuk-yazi-tr.png` });
  await page.locator('#reader-s-3').click();
  await page.waitForTimeout(400);
  await noSideScroll(page);
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/buyuk-yazi-cumle.png` });
    await page.keyboard.press('Escape');
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/genis.png` });
  }
});

test('a guest’s own text: Türkçe says that it needs an account', async ({ page, backend }) => {
  void backend;
  await paste(page, 'A walk', 'She left early.');
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  const note = page.getByTestId('analysis-note');
  await expect(note).toContainText('Türkçesi için Google ile giriş yap.');
  await expect(note.getByRole('button')).toBeVisible();
  await expect(page.getByTestId('reader-text')).toHaveText('She left early.');
  await noSideScroll(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/misafir.png` });
});

test('colours that arrive while a word is pressed: the word still opens', async ({ context, page, backend }) => {
  void backend;
  await FakeBackend.signIn(context);
  let answered = () => {};
  const gate = new Promise<void>((r) => (answered = r));
  await context.route(`${SUPABASE_URL}/functions/v1/ai-sentences`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const body = route.request().postDataJSON() as { sentences: { i: number; en: string }[] };
    await gate;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        prompt_version: 'sentences-v1',
        model: 'test',
        usage: null,
        sentences: body.sentences.map(({ i, en }) => {
          const row = STORY.find((r) => r[0] === en);
          return { i, tr: row?.[1] ?? 'Fener', parts: row ? analysis(row) : null };
        }),
      }),
    });
  });
  await paste(page, 'The Lighthouse', STORY.map((s) => s[0]).join(' '));
  await page.getByRole('button', { name: 'Renkler', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('analysis-note')).toHaveAttribute('data-state', 'busy');
  const text = page.getByTestId('reader-text');
  const box = (await text.getByRole('button', { name: 'appeared', exact: true }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const response = page.waitForResponse(/ai-sentences/);
  answered();
  await response;
  await page.waitForTimeout(700);
  await expect(text.locator('[data-role]')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'appeared' })).toBeVisible();
  await expect(text.locator('[data-role="v"]').first()).toBeVisible();
});
