import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import type { CardSentence } from '@/domain/examples';
import { findSpan, isValidSpan } from '@/domain/recognition';
import type { SentencePart } from '@/domain/sentenceParts';
import type { Sense } from '@/domain/types';
import { studyPosLabel } from './posText';
import { cn, Eyebrow, IconButton } from '@/ui';
import { usePronunciationBusy } from './pronunciation';
import { StructuredText } from './structure';

const meaningOf = (s: Pick<Sense, 'meaning_tr' | 'meaning_tr_override'>) =>
  s.meaning_tr_override ?? s.meaning_tr;

/** The sentence with the term set apart. Falls back to a text search when no span is stored. */
export function Sentence({
  sentence,
  span,
  term,
  className,
  size = 'text-lead',
  parts,
}: {
  sentence: string;
  span: [number, number] | null;
  term: string;
  className?: string;
  /** Text size class (cn does not merge two sizes, so a smaller sentence passes its own). */
  size?: string;
  /** "Cümle yapısı" is on: the parts to colour (useStructure.tsx). */
  parts?: readonly SentencePart[] | null;
}) {
  const at = span && isValidSpan(sentence, span) ? span : findSpan(sentence, term);
  return (
    <p lang="en" className={cn('font-serif text-wrap text-fg italic', size, className)}>
      {parts ? (
        <StructuredText text={sentence} lang="en" parts={parts} mark={at} />
      ) : at ? (
        <>
          {sentence.slice(0, at[0])}
          <mark className="rounded-xs bg-accent-soft px-0.5 font-semibold text-fg not-italic [box-decoration-break:clone]">
            {sentence.slice(at[0], at[1])}
          </mark>
          {sentence.slice(at[1])}
        </>
      ) : (
        sentence
      )}
    </p>
  );
}

/** The study card's sentence: 23 px, a little less where large text would push a long word out. */
export const SENTENCE_SIZE = 'text-[min(1.4375rem,9vw)] leading-[1.42] tracking-[-0.01em] wrap-break-word';

/** A Turkish meaning as the main thing of a card: 32 px, less where large text needs the room. */
export const MEANING_SIZE =
  'max-w-full text-[min(2rem,9.5vw)] leading-[1.19] tracking-[-0.015em] hyphens-auto wrap-break-word';

export interface SpeakProps {
  available: boolean;
  /** Speaks the term. */
  onSpeak: () => void;
  /** Speaks any English text (the example sentence on the back). */
  speakText?: (text: string) => void;
}

export function SpeakButton({
  available,
  onSpeak,
  label,
  className,
  variant = 'ghost',
}: Pick<SpeakProps, 'available' | 'onSpeak'> & {
  label?: string;
  className?: string;
  /** ghost (in text) or tonal (the card's speaker). */
  variant?: 'ghost' | 'tonal';
}) {
  const { t } = useTranslation();
  const { busy, run } = usePronunciationBusy();
  return (
    <IconButton
      icon="speaker"
      variant={variant}
      label={available ? (label ?? t('common.listen')) : t('review.noVoice')}
      aria-disabled={!available || undefined}
      aria-busy={busy || undefined}
      className={cn(
        className,
        !available && 'opacity-45 hover:bg-transparent hover:text-fg-muted',
        busy && 'motion-safe:animate-pulse',
      )}
      onClick={(e) => {
        e.stopPropagation();
        if (available) run(onSpeak);
      }}
    />
  );
}

/** "Cümleyi seslendir" as quiet text: the card's one round speaker is the word's (ADR 0092). */
export function SpeakSentence({ text, speech }: { text: string; speech: SpeakProps }) {
  const { t } = useTranslation();
  const { busy, run } = usePronunciationBusy();
  const { speakText, available } = speech;
  if (!speakText || !available) return null;
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      onClick={(e) => {
        e.stopPropagation();
        run(() => speakText(text));
      }}
      className={cn(
        '-my-1.5 min-h-11 text-left text-ui text-fg-muted underline-offset-4 hover:text-fg hover:underline',
        busy && 'motion-safe:animate-pulse',
      )}
    >
      {t('review.speakSentence')}
    </button>
  );
}

/** The sentence's Turkish; an example sentence's waits for a tap when the user chose that. */
export function SentenceTr({
  sentence,
  parts,
}: {
  sentence: CardSentence;
  parts?: readonly SentencePart[] | null;
}) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  if (!sentence.tr) return null;
  if (!sentence.trOnTap || shown)
    return (
      <p lang="tr" className={cn('text-body text-wrap', parts ? 'text-fg' : 'text-fg-muted')}>
        {parts ? <StructuredText text={sentence.tr} lang="tr" parts={parts} /> : sentence.tr}
      </p>
    );
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setShown(true);
      }}
      className="min-h-11 text-left text-ui font-semibold text-accent-text underline-offset-4 hover:underline"
    >
      {t('examples.showTr')}
    </button>
  );
}

/** Where a sentence comes from, when it is one of the user's texts. */
export function SentenceOrigin({ sentence }: { sentence: CardSentence }) {
  const { t } = useTranslation();
  if (sentence.origin !== 'text') return null;
  return (
    <p data-testid="sentence-from-text" className="text-caption text-fg-muted">
      {t('smart.rotation.fromText')}
    </p>
  );
}

/**
 * 2026-11-26 #5: the user's own sentence under the word bank's example that took its place
 * ("Senin örneğin"): smaller, with the user's translation when there is one.
 */
export function OwnSentence({
  view,
  speech,
}: {
  view: Pick<CardView, 'ownSentence' | 'note'>;
  speech: SpeakProps;
}) {
  const { t } = useTranslation();
  const own = view.ownSentence;
  if (!own) return null;
  return (
    <div data-testid="own-sentence" className="flex w-full flex-col items-start gap-1 px-4 text-left">
      <Eyebrow>{t('study.ownExample')}</Eyebrow>
      <Sentence sentence={own.text} span={own.span} term={view.note.term} size="text-lead" className="min-w-0" />
      {own.tr && (
        <p lang="tr" className="text-ui text-fg-muted">
          {own.tr}
        </p>
      )}
      <SpeakSentence text={own.text} speech={speech} />
    </div>
  );
}

export function Ipa({ ipa }: { ipa: string | null }) {
  if (!ipa) return null;
  return (
    <p lang="en" className="font-serif text-lead text-fg-muted">
      {ipa}
    </p>
  );
}

/** The meaning in the answer field; a word with several lists them, the asked one marked. */
export function SenseList({ view }: { view: CardView }) {
  const { t } = useTranslation();
  const { sense } = view;
  // A per-sense recognition card (split leech) covers only its own sense.
  const senses = view.card.sense_id && sense ? [sense] : view.senses;
  if (senses.length <= 1) {
    const only = senses[0];
    if (!only) return null;
    return (
      <div className="flex w-full flex-col items-start gap-1.5">
        <p lang="tr" data-reveal className={cn('font-semibold text-ink', MEANING_SIZE)}>
          {meaningOf(only)}
        </p>
        {only.gloss_en && (
          // The part of speech stands under the word.
          <p lang="en" className="font-serif text-ui text-fg-muted">
            {only.gloss_en}
          </p>
        )}
      </div>
    );
  }
  return (
    <ol className="flex w-full max-w-md flex-col gap-1 text-left">
      {senses.map((s, i) => {
        const shown = s.id === sense?.id;
        return (
          <li
            key={s.id}
            data-reveal={shown || undefined}
            className={cn(
              'flex gap-3 rounded-control px-3 py-2.5',
              shown && 'bg-accent-soft',
            )}
          >
            <span className="tabular w-4 shrink-0 pt-0.5 text-ui text-fg-muted">
              {i + 1}.
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p
                className={cn(
                  'text-fg',
                  shown ? 'text-title font-semibold' : 'text-lead',
                )}
              >
                {meaningOf(s)}
              </p>
              {(s.gloss_en || shown) && (
                <p className="text-meta text-fg-muted">
                  {s.gloss_en && (
                    <span>
                      {s.pos && <>{studyPosLabel(t, s.pos)}{' · '}</>}
                      <span lang="en">{s.gloss_en}</span>
                    </span>
                  )}
                  {shown && (
                    <span className="font-medium text-accent-text">
                      {s.gloss_en ? ' · ' : ''}
                      {t('review.shownSense')}
                    </span>
                  )}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
