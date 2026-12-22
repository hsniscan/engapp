// The study session's own card in a component test: the kind the session picks for the card
// (review/StudyKind), without the queue, the menu or the answer clock.
import type { CardView } from '@/data';
import { Rating } from '@/domain/types';
import type { SpeakProps } from '@/features/review/CardFaces';
import { StudyKind } from '@/features/review/StudyKind';

interface LiveCardProps {
  view: CardView;
  speech?: SpeakProps;
}

function LiveCard({ view, speech, revealed }: LiveCardProps & { revealed: boolean }) {
  return (
    <StudyKind
      view={view}
      speech={speech ?? { available: true, onSpeak: () => undefined }}
      revealed={revealed}
      onReveal={() => false}
      slow={false}
      knew={Rating.Good}
      onAnswer={() => undefined}
      ratingRef={null}
      showRef={null}
      frame={(body, footer) => (
        <>
          {body}
          {footer}
        </>
      )}
    />
  );
}

/** The question side. */
export const StudyFront = (props: LiveCardProps) => <LiveCard {...props} revealed={false} />;
/** The answer side. */
export const StudyBack = (props: LiveCardProps) => <LiveCard {...props} revealed />;
