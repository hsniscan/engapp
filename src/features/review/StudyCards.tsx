// Card content of the study session (ADR 0092): plain page, no framed card. The word stands large
// at the left in the same place on both faces, so nothing jumps when the answer shows: the word
// and its sentence stay, and the meaning with the sentence's Turkish comes under them in one
// pale field. One round speaker, beside the word; the sentence is heard from a quiet text button.
// Nothing stands above the word: its stage, level and the "zorlanıyor" marker are in the card menu
// ("Kelime bilgisi", CardInfo).
// Mnemonic, more example sentences and the word family follow under the card.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import { cardFormat } from '@/domain/formatLadder';
import type { SentencePart } from '@/domain/sentenceParts';
import { studyPosLabel } from './posText';
import { useRevealInView } from './useRevealInView';
import { useStructure } from './useStructure';
import { CardExamples } from '@/features/examples/ExamplesPanel';
import { CardBackExtras } from '@/features/family/CardBackExtras';
import { ContrastBack, ContrastFront, LeechHint, RescuePath } from '@/features/leech';
import { useMnemonic } from '@/features/mnemonics';
import { Card, cn } from '@/ui';
import {
  Ipa,
  OwnSentence,
  MEANING_SIZE,
  SENTENCE_SIZE,
  SenseList,
  Sentence,
  SentenceOrigin,
  SentenceTr,
  SpeakButton,
  SpeakSentence,
  type SpeakProps,
} from './CardFaces';
import { SentenceActions, StructuredText } from './structure';
import { meaningOf } from './study';
import { termBasis, termRowStyle } from './termFit';

export interface StudyCardProps {
  view: CardView;
  speech: SpeakProps;
}

/**
 * Where every card starts: 105 px under the top row on a phone, less on a short screen and at
 * large text sizes, so the answer stays on the screen. The same on both faces: nothing jumps.
 */
const CARD_TOP = 'pt-[clamp(0.5rem,20vh_-_4rem,6.5rem)]';

/** The pale field under the question: the meaning, or the result of a check. */
export function AnswerField({ children, label }: { children: ReactNode; label?: string }) {
  const { t } = useTranslation();
  const ref = useRevealInView();
  return (
    <div ref={ref} data-testid="answer-field" className="-mx-2 flex flex-col items-start gap-3 rounded-3xl bg-surface px-6 pt-6 pb-7">
      <h2 className="sr-only">{label ?? t('study.meaning')}</h2>
      {children}
    </div>
  );
}

/** One face of the card: plain page, no frame (ADR 0092). */
export function CardSurface({
  children,
  className,
  onClick,
  testId,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  testId?: 'study-front' | 'study-back';
}) {
  const { t } = useTranslation();
  return (
    <Card
      as="section"
      tone="plain"
      padding="none"
      data-testid={testId}
      // The front is a region ("Ön yüz"); the answer side's wrapper is "Arka yüz" (BackRegion).
      aria-label={testId === 'study-front' ? t('review.front') : undefined}
      onClick={onClick}
      className={cn(
        'flex flex-col px-2 pb-4',
        CARD_TOP,
        onClick && 'cursor-pointer',
        className,
      )}
    >
      {children}
    </Card>
  );
}

/** The answer side: the card and what follows it, one region ("Arka yüz"). */
export function BackRegion({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('review.back')} className="flex min-h-full flex-1 flex-col gap-3">
      {children}
    </section>
  );
}

/** A small titled card under the study card (mnemonic). */
export function ExtraCard({
  label,
  children,
  testId,
}: {
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Card as="section" aria-label={label} data-testid={testId} className="flex flex-col gap-1">
      <p className="text-ui text-fg-muted">{label}</p>
      <div className="text-ui text-fg">{children}</div>
    </Card>
  );
}

/** Mnemonic of a sense as its own small card ("Anımsatıcı"). */
export function MnemonicCard({ senseId }: { senseId: string | null | undefined }) {
  const { t } = useTranslation();
  const text = useMnemonic(senseId);
  if (!text) return null;
  return (
    <ExtraCard label={t('mnemonic.cardLabel')} testId="card-mnemonic">
      <p lang="tr">{text}</p>
    </ExtraCard>
  );
}

/** "Örnek cümleler" (collapsible, from the shared lexicon) as its own card. */
export function ExamplesCard({ view, speech }: StudyCardProps) {
  if (!view.senses.some((s) => s.lexicon_sense_id)) return null;
  return (
    // empty:hidden: CardExamples renders nothing when no sense has a sentence (2026-11-26 #9).
    <Card padding="none" className="px-5 py-3 empty:hidden">
      <CardExamples
        term={view.note.term}
        senses={view.senses}
        initialSenseId={view.sense?.id ?? null}
        speech={
          speech.speakText ? { available: speech.available, speak: speech.speakText } : undefined
        }
      />
    </Card>
  );
}

/** What the back shows under the card: mnemonic, more sentences, word family / false friends. */
export function BackExtras({ view, speech }: StudyCardProps) {
  const senses = view.sense ? [view.sense] : view.senses;
  return (
    <>
      {/* v0.5.3 B5: one recommended way to look at a word forgotten 3+ times. */}
      <RescuePath view={view} />
      {senses.map((s) => (
        <MnemonicCard key={s.id} senseId={s.id} />
      ))}
      <ExamplesCard view={view} speech={speech} />
      <div className="empty:hidden">
        <CardBackExtras note={view.note} />
      </div>
    </>
  );
}

/** The speaker of the card (tonal round IconButton, 44 px). */
export function PrimarySpeak({ speech, label }: { speech: SpeakProps; label?: string }) {
  return (
    <SpeakButton
      available={speech.available}
      onSpeak={speech.onSpeak}
      label={label}
      variant="tonal"
    />
  );
}

/** "isim" / "fiil": the part of speech of the sense asked, in the UI language. */
export function PosBadge({ view }: { view: CardView }) {
  const { t } = useTranslation();
  const pos = (view.sense ?? view.senses[0])?.pos;
  if (!pos) return null;
  return <span className="text-ui text-fg-muted">{studyPosLabel(t, pos)}</span>;
}

/** IPA and part of speech on one baseline. */
export function IpaPos({ view }: { view: CardView }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5 empty:hidden">
      <Ipa ipa={view.note.ipa} />
      <PosBadge view={view} />
    </div>
  );
}

/** An English word as large as the row allows, with its speaker at the right (or under it). */
export function FitTerm({
  term,
  size = 'card',
  speech,
  children,
  ...data
}: {
  term: string;
  size?: 'card' | 'result';
  speech?: SpeakProps;
  /** The word drawn letter by letter (a marked answer); the term itself by default. */
  children?: ReactNode;
  'data-testid'?: string;
  'data-answer'?: string;
  'data-choice'?: string;
}) {
  return (
    <div className="@container w-full">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" style={termRowStyle(term, size)}>
        <p
          lang="en"
          style={termBasis(term)}
          className="min-w-0 flex-1 font-serif leading-[1.09] tracking-[-0.03em] text-balance wrap-break-word text-ink"
          {...data}
        >
          {children ?? term}
        </p>
        {speech && <PrimarySpeak speech={speech} />}
      </div>
    </div>
  );
}

/** The word, its speaker, IPA and part of speech. */
export function TermHead({ view, speech }: { view: CardView; speech?: SpeakProps }) {
  const { note } = view;
  return (
    <div className="flex flex-col gap-2">
      <FitTerm term={note.term} speech={note.term_type === 'affix' ? undefined : speech} />
      <IpaPos view={view} />
    </div>
  );
}

// ------------------------------------------------------------------ Kelime çalışma

/** The card's sentence under the word: the same line on both faces. */
function CardSentenceLine({
  view,
  parts,
}: {
  view: CardView;
  parts?: readonly SentencePart[] | null;
}) {
  if (!view.sentence) return null;
  return (
    <Sentence
      sentence={view.sentence.text}
      span={view.sentence.span}
      term={view.note.term}
      size={SENTENCE_SIZE}
      parts={parts}
    />
  );
}

export function RecognitionFront({
  view,
  speech,
  onFlip,
}: StudyCardProps & { onFlip: () => void }) {
  const { note } = view;
  if (note.term_type === 'contrast') {
    return (
      <CardSurface onClick={onFlip} className="min-h-full flex-1" testId="study-front">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <ContrastFront view={view} />
        </div>
      </CardSurface>
    );
  }
  return (
    <CardSurface onClick={onFlip} className="min-h-full flex-1" testId="study-front">
      <div className="flex flex-col gap-5 pb-6">
        <TermHead view={view} speech={speech} />
        {/* B2 format ladder (ADR 0071): from Öğrenildi the term alone; the sentence is on the back. */}
        {view.sentence && cardFormat(view.card).sentenceOnFront && (
          <CardSentenceLine view={view} />
        )}
        <LeechHint view={view} />
      </div>
    </CardSurface>
  );
}

export function RecognitionBack({ view, speech }: StudyCardProps) {
  const structure = useStructure(view);
  const { note } = view;
  if (note.term_type === 'contrast') {
    return (
      <CardSurface testId="study-back" className="min-h-full flex-1">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center">
          <ContrastBack view={view} />
        </div>
      </CardSurface>
    );
  }
  return (
    <>
      <CardSurface className="min-h-full flex-1" testId="study-back">
        <div className="flex flex-col gap-5">
          <TermHead view={view} speech={speech} />
          <CardSentenceLine view={view} parts={structure.parts} />
          <AnswerField>
            <SenseList view={view} />
            {view.sentence && (
              <div className="flex flex-col items-start gap-1 empty:hidden">
                <SentenceOrigin sentence={view.sentence} />
                <SentenceTr
                  key={view.sentence.text}
                  sentence={view.sentence}
                  parts={structure.parts}
                />
                <SentenceActions>
                  <SpeakSentence text={view.sentence.text} speech={speech} />
                  {structure.toggle}
                </SentenceActions>
              </div>
            )}
          </AnswerField>
          <OwnSentence view={view} speech={speech} />
        </div>
      </CardSurface>
      <BackExtras view={view} speech={speech} />
    </>
  );
}

/**
 * Üretim's question: the Turkish meaning in the word's place, part of speech under it. The English
 * gloss is not shown here: it gives the answer away (2026-11-26 #12).
 */
export function MeaningHead({ view }: { view: CardView }) {
  const sense = view.sense;
  if (!sense) return null;
  const meaning = meaningOf(sense);
  return (
    <div className="flex flex-col gap-2">
      <p
        lang="tr"
        className={cn(
          'font-semibold text-balance wrap-break-word hyphens-auto text-ink',
          meaning.length > 26 ? 'text-heading' : MEANING_SIZE,
        )}
      >
        {meaning}
      </p>
      <PosBadge view={view} />
    </div>
  );
}

/** A sentence with the asked word left out, or filled in after the answer; it keeps its place. */
export function BlankSentence({
  before,
  answer,
  after,
  filled,
  testId,
  parts,
}: {
  before: string;
  answer: string;
  after: string;
  filled: boolean;
  testId?: string;
  /** "Cümle yapısı" is on (only a filled sentence). */
  parts?: readonly SentencePart[] | null;
}) {
  const { t } = useTranslation();
  if (filled && parts)
    return (
      <p lang="en" data-testid={testId} className={cn('font-serif text-wrap text-fg italic', SENTENCE_SIZE)}>
        <StructuredText
          text={before + answer + after}
          lang="en"
          parts={parts}
          mark={[before.length, before.length + answer.length]}
        />
      </p>
    );
  return (
    <p lang="en" data-testid={testId} className={cn('font-serif text-wrap text-fg italic', SENTENCE_SIZE)}>
      {before}
      {filled ? (
        <mark className="rounded-xs bg-accent-soft px-0.5 font-semibold text-fg not-italic [box-decoration-break:clone]">
          {answer}
        </mark>
      ) : (
        <span
          className="mx-0.5 inline-block translate-y-[0.15em] border-b-2 border-ink align-baseline"
          style={{ width: `${Math.max(3, Math.min(14, [...answer].length)) * 0.55}em` }}
        >
          <span className="sr-only">{t('study.blank')}</span>
        </span>
      )}
      {after}
    </p>
  );
}
