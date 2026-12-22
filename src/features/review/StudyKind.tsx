// The card on screen, by its type: which question it asks and how it is answered.
import { ClozeStudy } from './ClozeStudy';
import { DictationStudy } from './DictationStudy';
import { type KindProps, RecognitionStudy } from './kinds';
import { ProductionStudy } from './ProductionStudy';

export function StudyKind(props: KindProps) {
  const { card, note, cloze } = props.view;
  if (note.term_type !== 'contrast') {
    if (card.card_type === 'production') return <ProductionStudy {...props} />;
    if (card.card_type === 'cloze' && cloze) return <ClozeStudy {...props} />;
    if (card.card_type === 'dictation' && cloze) return <DictationStudy {...props} />;
  }
  return <RecognitionStudy {...props} />;
}
