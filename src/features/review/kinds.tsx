// What every card kind of the study session gets from the screen (redesign). Each kind draws
// its own card body and bottom bar inside the screen's frame.
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import { type AnswerMode, type RatingValue } from '@/domain/types';
import { Button } from '@/ui';
import type { SpeakProps } from './CardFaces';
import { RatingBar } from './RatingBar';
import { BackRegion, RecognitionBack, RecognitionFront } from './StudyCards';

export interface KindProps {
  view: CardView;
  speech: SpeakProps;
  /** The answer side is showing (session state "flipped"). */
  revealed: boolean;
  /** Show the answer side; `mode`: picked from choices, typed and checked, or flipped (default). */
  onReveal: (viaKeyboard: boolean, mode?: AnswerMode) => void;
  /**
   * v0.5.3 B6 (ADR 0071): the answer side came very late for this user and this format
   * (domain/pace.ts): a right answer then suggests Zor.
   */
  slow: boolean;
  /** What "Bildim" stores: Zor, İyi or Kolay from the answer's pace (ADR 0092). */
  knew: RatingValue;
  onAnswer: (rating: RatingValue, viaKeyboard: boolean) => void;
  ratingRef: Ref<HTMLDivElement>;
  showRef: Ref<HTMLButtonElement>;
  /** Puts the body and the bottom bar into the session frame. */
  frame: (body: ReactNode, footer: ReactNode, scrollLabel?: string) => ReactNode;
}

/** Kelime çalışma: the word, then its meaning, then "Bilemedim" / "Bildim". */
export function RecognitionStudy({
  view,
  speech,
  revealed,
  onReveal,
  onAnswer,
  ratingRef,
  showRef,
  frame,
  knew,
}: KindProps) {
  const { t } = useTranslation();
  if (revealed) {
    return frame(
      <BackRegion>
        <p className="sr-only" role="status">
          {t('study.answerShown')}
        </p>
        <RecognitionBack view={view} speech={speech} />
      </BackRegion>,
      <RatingBar
        ref={ratingRef}
        knew={knew}
        onAnswer={onAnswer}
      />,
      t('study.scrollCard'),
    );
  }
  return frame(
    <RecognitionFront view={view} speech={speech} onFlip={() => onReveal(false)} />,
    <div className="flex flex-col items-center gap-3">
      <p className="text-ui text-fg-muted">
        {t('study.askSelf')}
        <span className="hidden pointer-fine:inline"> {t('study.spaceKey')}</span>
      </p>
      <Button
        ref={showRef}
        size="lg"
        fullWidth
        className="h-16"
        onClick={(e) => onReveal(e.detail === 0)}
      >
        {t('review.showAnswer')}
      </Button>
    </div>,
  );
}
