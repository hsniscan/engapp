// The answer of the study session (ADR 0092, replaces the four rating buttons): the learner says
// only whether they knew it. "Bilemedim" is Tekrar; "Bildim" becomes Zor, İyi or Kolay from how
// fast the answer came (domain/pace.ts knewItRating). No interval and no colour code to weigh.
// After a checked answer (typed, picked from choices, dictated) there is nothing left to judge:
// one "Devam" applies the result, and a quiet line under it corrects the check ("Aslında
// bildim"). "Son cevabı geri al" is always at the top of the screen.
// Keys: Enter = Devam; 1 = Bilemedim, 2–4 = the exact Zor / İyi / Kolay (ReviewScreen).
import { forwardRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Rating as R, type RatingValue } from '@/domain/types';
import { buttonClasses, cn, Icon, ratings } from '@/ui';
import { ratingValue } from './study';

const nameOf = (value: RatingValue) => ratings.find((r) => ratingValue[r] === value)!;

export interface RatingBarProps {
  onAnswer: (rating: RatingValue, viaKeyboard: boolean) => void;
  /** What "Bildim" stores (Zor, İyi or Kolay, from the answer's pace). */
  knew: RatingValue;
  /** The result of a checked answer; absent when the learner judges alone. */
  suggested?: RatingValue | null;
  /** One short line on why a checked answer counts as it does. */
  reason?: string | null;
}

const answerClass = 'h-16 min-w-0 flex-1 px-3 text-lead';

export const RatingBar = forwardRef<HTMLDivElement, RatingBarProps>(function RatingBar(
  { onAnswer, knew, suggested, reason },
  ref,
) {
  const { t } = useTranslation();
  const checked = suggested != null;

  // Enter goes on after a checked answer; a focused button keeps its own Enter.
  useEffect(() => {
    if (suggested == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key !== 'Enter') return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]')) return;
      e.preventDefault();
      onAnswer(suggested, true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [suggested, onAnswer]);

  if (checked) {
    const missed = suggested === R.Again;
    const other = missed ? R.Good : R.Again;
    return (
      <div ref={ref} tabIndex={-1} className="flex flex-col items-center gap-1 outline-none">
        {reason && (
          <p className="pb-1 text-center text-meta text-fg-muted" data-testid="rating-reason">
            {reason}
          </p>
        )}
        <button
          type="button"
          data-testid="rating-continue"
          data-rating={nameOf(suggested)}
          onClick={(e) => onAnswer(suggested, e.detail === 0)}
          className={buttonClasses({ size: 'lg', fullWidth: true, className: 'h-16' })}
        >
          {t('study.next')}
        </button>
        <button
          type="button"
          data-testid="rating-correct"
          data-rating={nameOf(other)}
          onClick={(e) => onAnswer(other, e.detail === 0)}
          className="min-h-11 rounded-full px-5 text-ui text-fg-muted hover:bg-hover hover:text-fg"
        >
          {t(missed ? 'study.actuallyDid' : 'study.actuallyDidNot')}
        </button>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={t('study.askSelf')}
      className="flex gap-2.5 outline-none"
    >
      <button
        type="button"
        data-rating="again"
        onClick={(e) => onAnswer(R.Again, e.detail === 0)}
        className={buttonClasses({ variant: 'tonal', className: answerClass })}
      >
        <Icon name="x" size={21} strokeWidth={2} />
        {t('study.didNot')}
      </button>
      <button
        type="button"
        data-testid="rating-knew"
        data-rating={nameOf(knew)}
        onClick={(e) => onAnswer(knew, e.detail === 0)}
        className={cn(buttonClasses({ className: answerClass }))}
      >
        <Icon name="check" size={21} strokeWidth={2} />
        {t('study.did')}
      </button>
    </div>
  );
});
