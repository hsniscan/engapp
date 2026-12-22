import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addNoteWithSenses, applyWordBankPage, db, ensureSettings, getCardView, type CardView } from '@/data';
import type { CardType } from '@/domain/types';
import { setLevelDataForTests } from '@/data/levelData';
import { parseClientLevels } from '@/domain/level';
import { resetDb } from '@/test/db';
import { StudyBack, StudyFront } from '@/test/studyCard';
import { renderRoute } from '@/test/ui';
import { CardInfoDialog } from './CardInfo';

const T = Date.UTC(2026, 9, 21, 9);
const SENTENCE = 'I marked our anniversary on the calendar.';
const SENTENCE_TR = 'Yıldönümümüzü takvime işaretledim.';

async function viewOf(type: CardType): Promise<CardView> {
  const card = (await db.cards.toArray()).find((c) => c.card_type === type)!;
  return (await getCardView(card.id, T))!;
}

beforeEach(async () => {
  await resetDb();
  await ensureSettings(T);
  await addNoteWithSenses(
    {
      term: 'anniversary',
      ipa: '/ˌænəˈvɜːrsəri/',
      senses: [
        {
          meaning_tr: 'yıldönümü',
          pos: 'Noun',
          gloss_en: 'a date that is remembered because a special event happened',
          source_sentence: SENTENCE,
          source_sentence_tr: SENTENCE_TR,
          span: [13, 24],
        },
      ],
    },
    T,
  );
});

describe('card faces', () => {
  it('recognition back: Turkish part of speech, the translation and a sentence speak button', async () => {
    const speakText = vi.fn();
    const speech = { available: true, onSpeak: vi.fn(), speakText };
    const view = await viewOf('recognition');

    renderRoute(<StudyFront view={view} speech={speech} />);
    expect(screen.queryByText(SENTENCE_TR)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cümleyi seslendir' })).not.toBeInTheDocument();

    cleanup();
    renderRoute(<StudyBack view={view} speech={speech} />);
    expect(await screen.findByText('isim')).toBeInTheDocument();
    expect(screen.getByText('a date that is remembered because a special event happened')).toHaveAttribute('lang', 'en');
    expect(screen.queryByText(/Noun/)).not.toBeInTheDocument();
    expect(within(screen.getByTestId('answer-field')).getByText(SENTENCE_TR)).toHaveAttribute('lang', 'tr');
    fireEvent.click(screen.getByRole('button', { name: 'Cümleyi seslendir' }));
    expect(speakText).toHaveBeenCalledWith(SENTENCE);
    expect(speech.onSpeak).not.toHaveBeenCalled();
  });

  it('a per-sense recognition card (split leech) lists only its own sense on the back', async () => {
    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    const base = await viewOf('recognition');
    const own = { ...base.senses[0]!, id: 's-own', sense_no: 2, meaning_tr: 'tören günü' };
    const view: CardView = {
      ...base,
      card: { ...base.card, sense_id: own.id },
      senses: [base.senses[0]!, own],
      sense: own,
    };
    renderRoute(<StudyBack view={view} speech={speech} />);
    expect(await screen.findByText('tören günü')).toBeInTheDocument();
    expect(screen.queryByText('yıldönümü')).not.toBeInTheDocument();
    cleanup();
    // The note's own recognition card still lists every sense.
    renderRoute(<StudyBack view={{ ...view, card: base.card }} speech={speech} />);
    expect(await screen.findByText('yıldönümü')).toBeInTheDocument();
    expect(screen.getByText('tören günü')).toBeInTheDocument();
  });

  it('cloze: no translation or sentence playback on the front, both on the back', async () => {
    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    const view = await viewOf('cloze');

    renderRoute(<StudyFront view={view} speech={speech} />);
    expect(screen.queryByText(SENTENCE_TR)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cümleyi seslendir' })).not.toBeInTheDocument();

    renderRoute(<StudyBack view={view} speech={speech} />);
    expect(await screen.findByText(SENTENCE_TR)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cümleyi seslendir' })).toBeInTheDocument();
  });

  it('production back shows the translation; a sense without one shows no line', async () => {
    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    renderRoute(<StudyBack view={await viewOf('production')} speech={speech} />);
    expect(await screen.findByText(SENTENCE_TR)).toBeInTheDocument();

    const sense = (await db.senses.toArray())[0]!;
    await db.senses.put({ ...sense, source_sentence_tr: null });
    cleanup();
    renderRoute(<StudyBack view={await viewOf('production')} speech={speech} />);
    expect(await screen.findByText('yıldönümü')).toBeInTheDocument();
    expect(screen.queryByText(SENTENCE_TR)).not.toBeInTheDocument();
  });

  it('production front: no English gloss under the Turkish meaning (2026-11-26 #12)', async () => {
    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    renderRoute(<StudyFront view={await viewOf('production')} speech={speech} />);
    expect(await screen.findByText('yıldönümü')).toBeInTheDocument();
    expect(screen.queryByText(/a date that is remembered/)).not.toBeInTheDocument();
  });

  it('a phrasal verb chip reads "deyimsel fiil", with no English in it (2026-11-26 #12)', async () => {
    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    const view = await viewOf('recognition');
    const pv = { ...view, sense: { ...view.sense!, pos: 'phrasal verb' }, senses: [{ ...view.senses[0]!, pos: 'phrasal verb' }] };
    renderRoute(<StudyBack view={pv} speech={speech} />);
    expect(await screen.findByText('deyimsel fiil')).toBeInTheDocument();
    expect(screen.queryByText(/\(phrasal verb\)/)).not.toBeInTheDocument();
  });

  it('card menu: the level with its source; dashed for an AI estimate', async () => {
    setLevelDataForTests(parseClientLevels('# @min_zipf 3\nanniversary\t3.6\tn:B1:j:A2:Türkçede yıldönümü'));
    const view = await viewOf('recognition');
    renderRoute(<CardInfoDialog view={view} revealed open onOpenChange={vi.fn()} />);
    const badge = await screen.findByRole('img', { name: /Seviye A2, CEFR-J listesi/ });
    expect(badge).toHaveAttribute('data-level-source', 'cefrj');
    expect(badge.className).not.toContain('border-dashed');
    expect(await screen.findByText("CEFR-J: B1 → Türk öğrenci için A2 (yapay zekâ: Türkçede yıldönümü)")).toBeInTheDocument();
    cleanup();

    // A lexicon level (here an AI estimate) wins over the client file.
    const lexView: CardView = {
      ...view,
      lexicon: new Map([
        ['lex-1', { id: 'lex-1', term_id: 't', lemma: 'anniversary', lemma_norm: 'anniversary', term_type: 'word', pos: 'noun',
          gloss_en: 'g', meaning_tr: 'yıldönümü', ipa: null, updated_at: 1, cefr: 'B2', cefr_source: 'ai' }],
      ]),
      senses: view.senses.map((s) => ({ ...s, lexicon_sense_id: 'lex-1' })),
    };
    renderRoute(<CardInfoDialog view={lexView} revealed open onOpenChange={vi.fn()} />);
    const ai = await screen.findByRole('img', { name: /Seviye B2, Yapay zekâ tahmini/ });
    expect(ai.className).toContain('border-dashed');
    setLevelDataForTests(null);
  });

  it('an imported fragment gives way to the word bank example; the back keeps it as "Senin örneğin" (#5)', async () => {
    await applyWordBankPage([
      {
        lemma_norm: 'ugly',
        pos: 'adjective',
        lemma: 'ugly',
        cefr: 'A2',
        list_source: 'cefrj',
        zipf: 4.5,
        lexicon_term_id: null,
        senses: [
          {
            meaning_tr: 'çirkin',
            example_en: 'What an ugly old building!',
            example_tr: 'Ne çirkin, eski bir bina!',
            sense_id: null,
          },
        ],
        retired: false,
        server_seq: 1,
      },
    ]);
    const { note } = await addNoteWithSenses(
      { term: 'ugly', senses: [{ meaning_tr: 'çirkin', pos: 'adjective', source_sentence: 'ugly face', span: [0, 4] }] },
      T,
    );
    const card = (await db.cards.where('note_id').equals(note.id).toArray()).find((c) => c.card_type === 'recognition')!;
    const view = (await getCardView(card.id, T))!;
    expect(view.sentence).toMatchObject({ text: 'What an ugly old building!', tr: 'Ne çirkin, eski bir bina!', origin: 'bank' });
    expect(view.ownSentence).toEqual({ text: 'ugly face', span: [0, 4], tr: null });

    const speech = { available: true, onSpeak: vi.fn(), speakText: vi.fn() };
    // The study card: the sentence once, under the word; its Turkish and the meaning in one field.
    renderRoute(<StudyBack view={view} speech={speech} />);
    const own = await screen.findByTestId('own-sentence');
    expect(own).toHaveTextContent('Senin örneğin');
    // Set like every other English sentence: the serif, in italics.
    expect(within(own).getByText((_, el) => el?.tagName === 'P' && el.textContent === 'ugly face')).toHaveClass('font-serif', 'italic');
    expect(screen.getAllByText((_, el) => el?.tagName === 'P' && el.textContent === 'What an ugly old building!')).toHaveLength(1);
    expect(screen.getByTestId('answer-field')).toHaveTextContent('çirkin');
    expect(screen.getByTestId('answer-field')).toHaveTextContent('Ne çirkin, eski bir bina!');
    // One round speaker, the word's; the sentence is heard from a text button.
    expect(screen.getAllByRole('button', { name: 'Sesli dinle' })).toHaveLength(1);

    // A full sentence the user translated stays the card's own sentence.
    const kept = await getCardView(
      (await db.cards.toArray()).find((c) => c.card_type === 'recognition' && c.note_id !== note.id)!.id,
      T,
    );
    expect(kept!.sentence?.text).toBe(SENTENCE);
    expect(kept!.ownSentence).toBeNull();
  });
});
