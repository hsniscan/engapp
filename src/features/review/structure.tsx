// How a study card draws its sentence with the parts coloured (useStructure.tsx, decision 0095).
import type { ReactNode } from 'react';
import type { SentencePart } from '@/domain/sentenceParts';
import { ColouredSentence } from '@/features/sentence';

/** The quiet actions of a card's sentence on one row. */
export function SentenceActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-x-6 empty:hidden">{children}</div>;
}

/**
 * A text of the card with its parts coloured. The colour takes no room of its own (the side
 * padding is taken back by a margin), so no word moves when it is switched on; its paragraph has
 * `text-wrap`, because the page's `pretty` wrapping breaks the lines anew once there are spans in
 * them. `mark`: the card's term, drawn as it is without colours.
 */
export function StructuredText({
  text,
  lang,
  parts,
  mark,
}: {
  text: string;
  lang: 'en' | 'tr';
  parts: readonly SentencePart[];
  mark?: readonly [number, number] | null;
}) {
  return (
    <ColouredSentence
      text={text}
      lang={lang}
      parts={parts}
      className="[&_[data-part]]:-mx-0.5 [&_[data-part]]:px-0.5"
      renderRun={
        mark
          ? (run, start) => {
              const a = Math.max(0, mark[0] - start);
              const b = Math.min(run.length, mark[1] - start);
              if (a >= b) return run;
              return (
                <>
                  {run.slice(0, a)}
                  <span className="px-0.5 font-semibold not-italic">{run.slice(a, b)}</span>
                  {run.slice(b)}
                </>
              );
            }
          : undefined
      }
    />
  );
}
