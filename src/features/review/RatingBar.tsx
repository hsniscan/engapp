// The answer of the study session (ADR 0092, replaces the four rating buttons): the learner says
// only whether they knew it. "Bilemedim" is Tekrar; "Bildim" becomes Zor, İyi or Kolay from how
// fast the answer came (domain/pace.ts knewItRating). No interval and no colour code to weigh.
// After a checked answer (typed, picked from choices, dictated) there is nothing left to judge:
// one "Devam" applies the result, and a quiet line under it corrects the check ("Aslında
// bildim"; a typing slip, "neredeyse", can go either way). "Son cevabı geri al" is always at the top of the screen.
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
  /** "Neredeyse": the rating "Aslında bildim" raises the result to (domain raisedRating). */
  raise?: RatingValue | null;
  /** One short line on why a checked answer counts as it does. */
  reason?: string | null;
}

const answerClass = 'min-h-16 min-w-0 flex-1 px-2 text-lead';
// Large text on a phone: the words need the room, the icons go.
const iconClass = 'hidden @[20rem]:block';

export const RatingBar = forwardRef<HTMLDivElement, RatingBarProps>(function RatingBar(
  { onAnswer, knew, suggested, raise, reason },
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
    // What the learner may say instead of the check.
    const corrections: { rating: RatingValue; label: string }[] =
      suggested === R.Again
        ? [{ rating: R.Good, label: t('study.actuallyDid') }]
        : [
            ...(raise != null ? [{ rating: raise, label: t('study.actuallyDid') }] : []),
            { rating: R.Again, label: t('study.actuallyDidNot') },
          ];
    return (
      <div
        ref={ref}
        tabIndex={-1}
        role="group"
        aria-label={t('study.result.label')}
        className="flex flex-col items-center gap-1 outline-none"
      >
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
        <div className="flex flex-wrap justify-center gap-x-2">
          {corrections.map(({ rating, label }) => (
            <button
              key={rating}
              type="button"
              data-testid="rating-correct"
              data-rating={nameOf(rating)}
              onClick={(e) => onAnswer(rating, e.detail === 0)}
              className="min-h-11 rounded-full px-4 text-ui text-fg-muted hover:bg-hover hover:text-fg"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={t('study.askSelf')}
      className="@container flex gap-2.5 outline-none"
    >
      <button
        type="button"
        data-rating="again"
        onClick={(e) => onAnswer(R.Again, e.detail === 0)}
        className={buttonClasses({ variant: 'tonal', className: answerClass })}
      >
        <Icon name="x" size={21} strokeWidth={2} className={iconClass} />
        {t('study.didNot')}
      </button>
      <button
        type="button"
        data-testid="rating-knew"
        data-rating={nameOf(knew)}
        onClick={(e) => onAnswer(knew, e.detail === 0)}
        className={cn(buttonClasses({ className: answerClass }))}
      >
        <Icon name="check" size={21} strokeWidth={2} className={iconClass} />
        {t('study.did')}
      </button>
    </div>
  );
});
