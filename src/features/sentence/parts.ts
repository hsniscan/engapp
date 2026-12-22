// How a part of a sentence is drawn (decision 0095): a pale field behind the words, the same in
// English and Turkish. Full class names, so Tailwind finds them.
import type { PartRole } from '@/domain/sentenceParts';

export const PART_FILL: Record<PartRole, string> = {
  s: 'bg-part-s',
  v: 'bg-part-v',
  o: 'bg-part-o',
  y: 'bg-part-y',
  z: 'bg-part-z',
};

/** The part's name in the i18n files: t(`sentence.role.${PART_KEY[r]}.name`). */
export const PART_KEY = { s: 'subject', v: 'verb', o: 'object', y: 'place', z: 'time' } as const satisfies Record<
  PartRole,
  string
>;
