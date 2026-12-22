// What every card kind of the study session gets from the screen (redesign). Each kind draws
// its own card body and bottom bar inside the screen's frame.
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import { type AnswerMode, type RatingValue } from '@/domain/types';
import type { SpeakProps } from './CardFaces';
import { RatingBar } from './RatingBar';
import { ShowAnswer } from './ShowAnswer';
import { BackRegion, RecognitionBack, RecognitionFront } from './StudyCards';

export interface KindProps {
  view: CardView;
  speech: SpeakProps;
  /** The answer side is showing (session state "flipped"). */
  revealed: boolean;
  /**
   * Show the answer side; `mode`: picked from choices, typed and checked, or flipped (default).
   * False when it was a stray tap: the front stays as it is. `viaKeyboard` with 'typed' is Enter
   * in the answer field, which is never a stray tap.
   */
  onReveal: (viaKeyboard: boolean, mode?: AnswerMode) => boolean;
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
    <ShowAnswer
      ref={showRef}
      hint={t(view.note.term_type === 'contrast' ? 'study.askSelf' : 'study.askMeaning')}
      onShow={(viaKeyboard) => onReveal(viaKeyboard)}
    />,
  );
}
