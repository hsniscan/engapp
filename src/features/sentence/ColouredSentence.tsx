// One sentence with its parts coloured (decision 0095). Used by the reader, the sentence view of
// its sheet, "Cümle yapısı" and study cards; it knows nothing of any of them.
//
// Colour is never the only sign: every part names its job to a screen reader ("a small boat,
// özne"), and with high contrast it also has a line under it. A tappable part is an inline
// role="button", not a <button>: a real button is one unbreakable box, and a long part has to
// flow over lines like the rest of the sentence.
import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { partRuns, type SentencePart } from '@/domain/sentenceParts';
import { cn } from '@/ui';
import { PART_FILL, PART_KEY } from './parts';

export interface ColouredSentenceProps {
  text: string;
  lang: 'en' | 'tr';
  /** Null draws the plain sentence. */
  parts: readonly SentencePart[] | null;
  /** Makes the parts tappable; gets the index into `parts`. */
  onPart?: (part: number) => void;
  /** The part that stands out; the others lose their fill. */
  active?: number | null;
  /** Draws a run's words (the reader's tappable words). `start`: where the run begins in `text`. */
  renderRun?: (text: string, start: number) => ReactNode;
  className?: string;
}

/** Room on the sides so that a very short part ("I", "o") is still about 44 px wide. */
const sidePadding = (text: string) => `max(0.375rem, (2.75rem - ${(text.length * 0.7).toFixed(1)}ch) / 2)`;

export function ColouredSentence({
  text,
  lang,
  parts,
  onPart,
  active = null,
  renderRun,
  className,
}: ColouredSentenceProps) {
  const { t } = useTranslation();
  const runs = partRuns(text, parts ?? [], lang);
  const starts = runs.map((_, i) => runs.slice(0, i).reduce((n, r) => n + r.text.length, 0));
  return (
    <span lang={lang} className={className}>
      {runs.map((run, i) => {
        const start = starts[i]!;
        const words = renderRun ? renderRun(run.text, start) : run.text;
        if (run.part === null || !parts) return <span key={start}>{words}</span>;
        const part = run.part;
        const role = parts[part]!.r;
        const on = active === part;
        const tap = onPart && {
          role: 'button',
          tabIndex: 0,
          'aria-pressed': on,
          onClick: () => onPart(part),
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onPart(part);
          },
          style: { paddingInline: sidePadding(run.text) },
        };
        return (
          <span
            key={start}
            data-part={part}
            data-role={role}
            className={cn(
              'box-decoration-clone transition-colors duration-(--duration-micro) contrast-more:underline contrast-more:decoration-2 contrast-more:underline-offset-4',
              // The clear border is part of the tap target (44 px high), not of the fill.
              tap
                ? 'cursor-pointer rounded-[8px/16px] border-y-8 border-transparent bg-clip-padding py-1'
                : 'rounded-sm px-1 py-0.5',
              active === null || on ? PART_FILL[role] : 'text-fg-muted',
            )}
            {...tap}
          >
            {words}
            <span lang="tr" className="sr-only select-none">
              , {t(`sentence.role.${PART_KEY[role]}.name`)}
            </span>
          </span>
        );
      })}
    </span>
  );
}
