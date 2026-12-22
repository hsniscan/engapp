// "Cümle yapısı" on the answer side of a study card (decision 0095): one quiet button colours the
// card's sentence and its Turkish where they stand. Off by default, and only when both texts are
// the ones that were analysed.
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { analysedForSense, type CardView, logError } from '@/data';
import type { SentencePart } from '@/domain/sentenceParts';

export interface Structure {
  /** The parts to colour now; null while it is off. */
  parts: readonly SentencePart[] | null;
  /** The button, or null when this sentence has no parts. */
  toggle: ReactNode;
}

export function useStructure(view: Pick<CardView, 'sense' | 'sentence'>): Structure {
  const { t } = useTranslation();
  const senseId = view.sense?.id ?? null;
  const { text = null, tr = null, trOnTap = false, parts: shared = null } = view.sentence ?? {};
  const [onFor, setOnFor] = useState<string | null>(null);
  const own = useLiveQuery(
    () =>
      senseId && text && tr && !shared
        ? analysedForSense(senseId).catch((e: unknown) => {
            void logError(e, 'study.structure');
            return null;
          })
        : null,
    [senseId, text, tr, shared],
  );
  // A shared example sentence brings its own parts; the card's own sentence has them on the sense.
  const analysed = shared && text && tr ? { en: text, tr, parts: shared } : own;
  if (!analysed?.parts?.length || trOnTap || analysed.en !== text || analysed.tr !== tr)
    return { parts: null, toggle: null };
  // Kept per sentence, so the next card starts plain.
  const on = onFor === text;
  return {
    parts: on ? analysed.parts : null,
    toggle: (
      <button
        type="button"
        aria-pressed={on}
        data-testid="card-structure"
        onClick={(e) => {
          e.stopPropagation();
          setOnFor(on ? null : text);
        }}
        className="-my-1.5 min-h-11 text-left text-ui text-fg-muted underline-offset-4 hover:text-fg hover:underline aria-pressed:text-accent-text aria-pressed:underline"
      >
        {t('partsStudy.title')}
      </button>
    ),
  };
}
