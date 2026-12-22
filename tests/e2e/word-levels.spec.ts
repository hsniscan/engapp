import { FAKE_SPECS } from '../../src/features/import/testing/fakeSpecs.ts';
import { addWord, dumpTables, expect, test, type Word } from './support/app.ts';
import { FakeBackend } from './support/backend.ts';

// v0.2 İP2 "Kelime seviyesi": badges from the cached level file (guest, no backend), the level
// filter and sort on the Cards screen, the user's own level, the card-back explanation and the
// Kaynaklar page.

const LEVEL_WORDS: Word[] = [
  { term: 'television', meaning: 'televizyon' }, // CEFR-J A1
  { term: 'reluctant', meaning: 'isteksiz' }, // CEFR-J B2
  { term: 'thrive', meaning: 'gelişmek' }, // not in the lists: frequency (Zipf 3.7) → B2
];

test('Words: levels in the word sheet, filter and sort by level, and the user’s own level', async ({
  page,
}) => {
  for (const w of LEVEL_WORDS) await addWord(page, w);
  await page.goto('/decks');
  const list = page.getByRole('list', { name: 'Kelimeler' });
  const row = (term: string) => list.getByRole('listitem').filter({ hasText: term });
  const terms = list.locator('[lang="en"]');
  const openWord = async (term: string) => {
    await row(term).getByRole('button').first().click();
    const sheet = page.getByRole('dialog', { name: term });
    await expect(sheet).toBeVisible();
    return sheet;
  };
  const closeSheet = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  // Badges in the word sheet: list level and frequency level, named with their source.
  for (const [term, name] of [
    ['television', 'Seviye A1, CEFR-J listesi'],
    ['reluctant', 'Seviye B2, CEFR-J listesi'],
    ['thrive', 'Seviye B2, Sıklık verisi'],
  ] as const) {
    const sheet = await openWord(term);
    await expect(sheet.getByRole('img', { name })).toBeVisible();
    await closeSheet();
  }

  // Filter: B2 only, kept in the URL. Level and sort live in the "Süz ve sırala" sheet.
  const pick = async (field: string, option: string | RegExp) => {
    await page.getByRole('button', { name: /^Süz ve sırala($|,)/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Süz ve sırala' });
    await sheet.getByRole('combobox', { name: field }).click();
    await page.getByRole('option', { name: option }).click();
    await sheet.getByRole('button', { name: 'Bitti' }).click();
    await expect(sheet).toBeHidden();
  };
  await pick('Seviye', /^B2/);
  await expect(page).toHaveURL(/[?&]level=B2/);
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(row('television')).toHaveCount(0);

  // Back to all levels; sort hardest first, then easiest first. While sorted by level, each row
  // names its level.
  await pick('Seviye', 'Tüm seviyeler');
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await pick('Sıralama', 'Seviye: zordan kolaya');
  await expect(terms).toHaveText(['reluctant', 'thrive', 'television']);
  await pick('Sıralama', 'Seviye: kolaydan zora');
  await expect(terms).toHaveText(['television', 'reluctant', 'thrive']);
  await expect(row('television').getByText('A1, Yeni', { exact: true })).toBeVisible();
  await expect(row('reluctant').getByText('B2, Yeni', { exact: true })).toBeVisible();
  await expect(row('thrive').getByText('B2, Yeni', { exact: true })).toBeVisible();

  // The user's own level, from the word sheet: applied at once, synced column, only theirs.
  const sheet = await openWord('television');
  const section = sheet.getByTestId('level-section');
  await expect(section.getByTestId('level-explanation')).toContainText('CEFR-J listesi');
  await section.getByRole('combobox', { name: 'Bu kelimenin seviyesi' }).click();
  await page.getByRole('option', { name: /^C1/ }).click();
  await expect(section.getByRole('img', { name: 'Seviye C1, Senin seçimin' })).toBeVisible();
  await expect(section.getByTestId('level-explanation')).toContainText(
    'Otomatik seviye: A1 (CEFR-J listesi).',
  );
  await closeSheet();
  await expect(row('television').getByText('C1, Yeni', { exact: true })).toBeVisible();

  const { notes } = await dumpTables(page, ['notes']);
  const tv = (notes as { term: string; level_override: string | null }[]).find(
    (n) => n.term === 'television',
  );
  expect(tv?.level_override).toBe('C1');

  // Survives a reload; "Otomatik" clears it.
  await page.reload();
  await expect(row('television').getByText('C1, Yeni', { exact: true })).toBeVisible();
  const again = await openWord('television');
  await expect(again.getByRole('img', { name: 'Seviye C1, Senin seçimin' })).toBeVisible();
  await again.getByRole('combobox', { name: 'Bu kelimenin seviyesi' }).click();
  await page.getByRole('option', { name: 'Otomatik (A1)' }).click();
  await expect(again.getByRole('img', { name: 'Seviye A1, CEFR-J listesi' })).toBeVisible();
  await closeSheet();
  await expect(row('television').getByText('A1, Yeni', { exact: true })).toBeVisible();
});

test('card menu "Kelime bilgisi": the level explains itself and links to Kaynaklar', async ({
  page,
}) => {
  await addWord(page, LEVEL_WORDS[1]!);
  await page.goto('/review');
  await expect(page.getByRole('button', { name: 'Cevabı göster', disabled: false })).toBeVisible();
  await page.locator('body').press('Space');
  await expect(page.getByTestId('study-back')).toBeVisible();
  await page.getByRole('button', { name: 'Kart seçenekleri' }).click();
  await page.getByRole('menuitem', { name: 'Kelime bilgisi' }).click();
  const dialog = page.getByRole('dialog', { name: /reluctant/ });
  await expect(dialog.getByRole('img', { name: 'Seviye B2, CEFR-J listesi' })).toBeVisible();
  await expect(dialog.getByTestId('level-explanation')).toContainText('CEFR-J kelime listesinde');
  await dialog.getByRole('link', { name: 'Kaynaklar' }).click();

  await expect(page).toHaveURL(/\/settings\/kaynaklar$/);
  await expect(page.getByRole('heading', { name: 'Kaynaklar', level: 1 })).toBeVisible();
});

test('Kaynaklar lists every source with its licence; Settings → Hakkında reaches it', async ({
  page,
}) => {
  await page.goto('/settings/kaynaklar');
  await expect(page.getByRole('heading', { name: 'Kaynaklar', level: 1 })).toBeVisible();
  const sources = page.getByRole('list', { name: 'Kaynaklar' });
  await expect(sources.getByRole('heading', { name: 'CEFR-J Wordlist 1.5' })).toBeVisible();
  await expect(
    sources.getByText('Kaynak gösterilerek araştırma ve ticari amaçla ücretsiz kullanılabilir.'),
  ).toBeVisible();
  await expect(
    sources.getByRole('heading', { name: 'Octanove Vocabulary Profile C1/C2 1.0' }),
  ).toBeVisible();
  await expect(sources.getByRole('heading', { name: 'wordfreq 3.1.1' })).toBeVisible();
  // Octanove and the Wiktionary phrasal verb list share CC BY-SA 4.0 (ADR 0074).
  await expect(sources.getByText('CC BY-SA 4.0', { exact: true })).toHaveCount(2);
  await expect(sources.getByRole('heading', { name: 'Tatoeba' })).toBeVisible();
  await expect(sources.getByText('CC BY 2.0 FR', { exact: true })).toBeVisible();
  await expect(sources.getByRole('heading', { name: 'Wiktionary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Örnek cümleler', level: 2 })).toBeVisible();

  // The settings page reaches it through "Hakkında ve yardım".
  await page.locator('a[href="/settings/hakkinda"]').click();
  await expect(page).toHaveURL(/\/settings\/hakkinda$/);
  await page
    .getByRole('link', { name: /Kaynaklar/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Kaynaklar', level: 1 })).toBeVisible();
});

test('the level file is a separate asset fetched on first need, not part of the app bundle', async ({
  page,
}) => {
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (/\/assets\/client-levels-[^/]+\.tsv$/.test(new URL(r.url()).pathname))
      fetched.push(r.url());
  });
  await page.goto('/add');
  await addWord(page, LEVEL_WORDS[0]!);
  await page.goto('/decks');
  await page.getByRole('list', { name: 'Kelimeler' }).getByRole('button').first().click();
  await expect(page.getByRole('img', { name: 'Seviye A1, CEFR-J listesi' })).toBeVisible();
  expect(fetched).toHaveLength(1);
});

test('signed in: levels stored with the lexicon by ai-extract; an AI guess has a dashed badge', async ({
  page,
  context,
  backend,
}) => {
  await FakeBackend.signIn(context);
  const specs = FAKE_SPECS.filter((s) => ['reluctant', 'backfire', 'cut corners'].includes(s.term));
  // A B2 learner: the two B2 words are pre-selected, the C1 idiom (one above) is picked by hand.
  await page.goto('/settings/seviye');
  await page.getByRole('combobox', { name: 'Seviyen' }).click();
  await page.getByRole('option', { name: /^B2/ }).click();
  await expect(page.getByRole('combobox', { name: 'Seviyen' })).toContainText('B2');
  await page.goto('/add?tab=paste');
  await expect(page.getByRole('status', { name: 'Eşitleme durumu: Eşitlendi' })).toBeVisible();
  await page.getByLabel('İngilizce metin').fill(specs.map((s) => s.sentence).join(' '));
  await page.getByRole('button', { name: 'Metindeki yeni kelimeleri bul' }).click();
  await expect(page.getByTestId('smart-summary')).toBeVisible();
  expect(backend.model.calls).toBe(1);
  await page.getByRole('checkbox', { name: 'cut corners seç' }).click();
  await page.getByRole('button', { name: '3 kelimeyi ekle' }).click();
  await expect(page).toHaveURL(/\/decks/);

  const list = page.getByRole('list', { name: 'Kelimeler' });
  const open = async (term: string) => {
    await list.getByRole('listitem').filter({ hasText: term }).getByRole('button').first().click();
    const sheet = page.getByRole('dialog', { name: term });
    await expect(sheet).toBeVisible();
    return sheet;
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  // In the word sheet: the list level wins over the model's guess (B1).
  await expect(
    (await open('reluctant')).getByRole('img', { name: 'Seviye B2, CEFR-J listesi' }),
  ).toBeVisible();
  await close();
  // Not in the list: the guess, bounded by frequency; dashed.
  const ai = (await open('backfire')).getByRole('img', {
    name: 'Seviye B2, Yapay zekâ tahmini',
  });
  await expect(ai).toBeVisible();
  await expect(ai).toHaveCSS('border-top-style', 'dashed');
  await close();
  await expect(
    (await open('cut corners')).getByRole('img', { name: 'Seviye C1, Yapay zekâ tahmini' }),
  ).toBeVisible();

  // The level came with the lexicon row (shared data), not from the device's level file.
  const { lexicon_cache } = await dumpTables(page, ['lexicon_cache']);
  const backfire = (
    lexicon_cache as { lemma_norm: string; cefr?: string; cefr_source?: string }[]
  ).find((l) => l.lemma_norm === 'backfire');
  expect(backfire).toMatchObject({ cefr: 'B2', cefr_source: 'ai' });
});
