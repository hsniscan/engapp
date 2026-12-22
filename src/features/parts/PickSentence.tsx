// The English sentence of a "Cümle yapısı" question: every word can be tapped, and a part takes
// its colour once it is found. Nothing shows where the parts are before that. One tab stop; the
// arrow keys move between the words, Enter or Space chooses.
import { type KeyboardEvent, type Ref, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { moveWord, wordRuns } from '@/domain/partsQuiz';
import type { PartRole, SentencePart } from '@/domain/sentenceParts';
import type { ActionVia } from '@/domain/tapGuard';
import { PART_FILL, PART_KEY } from '@/features/sentence';
import { cn } from '@/ui';

export interface PickSentenceHandle {
  focus: (options?: FocusOptions) => void;
}

export interface PickSentenceProps {
  ref?: Ref<PickSentenceHandle>;
  /** Give the element a `key` per sentence: the arrow keys start at its first word. */
  text: string;
  parts: readonly SentencePart[];
  /** The roles that show their colour. */
  open: readonly PartRole[];
  /** The part tapped by mistake: a neutral field shows what the hint is about. */
  mistaken: number | null;
  /** The parts the tapped word stands in (partsQuiz pickedPart); empty: none. */
  onPick: (parts: readonly number[], via: ActionVia) => void;
}

export function PickSentence({ ref, text, parts, open, mistaken, onPick }: PickSentenceProps) {
  const { t } = useTranslation();
  const box = useRef<HTMLParagraphElement>(null);
  const [current, setCurrent] = useState(0);
  const runs = useMemo(() => wordRuns(text, parts), [text, parts]);
  const words = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-word]') ?? [])];
  useImperativeHandle(ref, () => ({ focus: (options) => words()[current]?.focus(options) }));

  const onKeyDown = (e: KeyboardEvent, at: number, picked: readonly number[]) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) onPick(picked, 'key');
      return;
    }
    const list = words();
    const to = moveWord(e.key, at, list.length);
    if (to === null) return;
    e.preventDefault();
    setCurrent(to);
    list[to]?.focus();
  };

  let n = 0;
  return (
    <p
      ref={box}
      role="group"
      lang="en"
      aria-labelledby="parts-question"
      data-testid="pick-sentence"
      // The type of SentencePair (size lg), which takes this place once every part is found.
      className="font-serif text-heading leading-[3rem] text-wrap [overflow-wrap:anywhere] text-fg"
    >
      {runs.map((run, i) => {
        const role = run.part === null ? null : parts[run.part]!.r;
        const shown = role !== null && open.includes(role);
        return (
          <span
            key={i}
            data-role={shown ? role : undefined}
            className={cn(
              // The side padding is taken back by the margin: a found part moves no word.
              '-mx-0.5 rounded-sm box-decoration-clone px-0.5 py-0.5 transition-colors duration-(--duration-micro)',
              shown
                ? cn(
                    PART_FILL[role],
                    'contrast-more:underline contrast-more:decoration-2 contrast-more:underline-offset-4',
                  )
                : run.part !== null && run.part === mistaken && 'bg-field',
            )}
          >
            {run.pieces.map((p, k) => {
              if (!p.word) return <span key={k}>{p.text}</span>;
              // "'s" of "It's": part of the word before it, so no stop of its own.
              if (p.tail)
                return (
                  <span
                    key={k}
                    onClick={() => onPick(p.parts, 'tap')}
                    className="cursor-pointer border-y-8 border-transparent bg-clip-padding py-1 pr-[0.12em] select-none"
                  >
                    {p.text}
                  </span>
                );
              const at = n++;
              return (
                <span
                  key={k}
                  role="button"
                  data-word={at}
                  tabIndex={at === current ? 0 : -1}
                  onClick={() => {
                    setCurrent(at);
                    onPick(p.parts, 'tap');
                  }}
                  onKeyDown={(e) => onKeyDown(e, at, p.parts)}
                  // The clear border and half of the space beside it belong to the tap target.
                  className="-mx-[0.12em] cursor-pointer rounded-sm border-y-8 border-transparent bg-clip-padding px-[0.12em] py-1 select-none"
                >
                  {p.text}
                </span>
              );
            })}
            {shown && (
              <span lang="tr" className="sr-only">
                , {t(`sentence.role.${PART_KEY[role]}.name`)}
              </span>
            )}
          </span>
        );
      })}
    </p>
  );
}
