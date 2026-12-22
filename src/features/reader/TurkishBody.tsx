// The text in Turkish, in the place of the English (decision 0095): the same paragraphs, the
// same sentences in the same order, each with its reader index, so the position, listening and
// resuming work as in English. A sentence without Turkish yet stays in English, quieter. Every
// sentence opens its Cümle view.
import { memo } from 'react';
import type { AnalysedSentence } from '@/domain/sentenceParts';
import type { ReaderParagraph, TokenizedText } from '@/domain/readerTokens';
import { ColouredSentence } from '@/features/sentence';
import { cn } from '@/ui';

interface Props {
  text: TokenizedText;
  /** The sentences as written (English). */
  sentences: readonly string[];
  /** Per sentence: its Turkish, or null. */
  analysed: readonly (AnalysedSentence | null)[];
  coloured: boolean;
  /** The sentence whose Cümle view is open. */
  open: number | null;
  speaking: number | null;
  onSentence: (sentence: number) => void;
  fontScale?: number;
}

export function TurkishBody({ text, fontScale = 1, open, speaking, ...rest }: Props) {
  const within = (p: ReaderParagraph, s: number | null) =>
    s !== null && s >= p.firstSentence && s < p.endSentence ? s : null;
  return (
    <div
      lang="tr"
      className="flex flex-col gap-5 text-reading text-fg [overflow-wrap:anywhere]"
      // The sans reads larger than the serif: a little smaller, so a page holds about as much.
      style={{ fontSize: `calc(var(--text-reading) * ${0.88 * fontScale})`, lineHeight: 1.8 }}
      data-testid="reader-text"
      data-view="tr"
    >
      {text.paragraphs.map((p, i) => (
        <Paragraph key={i} index={i} paragraph={p} open={within(p, open)} speaking={within(p, speaking)} {...rest} />
      ))}
    </div>
  );
}

const Paragraph = memo(function Paragraph({
  index,
  paragraph,
  sentences,
  analysed,
  coloured,
  open,
  speaking,
  onSentence,
}: Omit<Props, 'text' | 'fontScale'> & { index: number; paragraph: ReaderParagraph }) {
  const out: React.ReactNode[] = [];
  for (let s = paragraph.firstSentence; s < paragraph.endSentence; s++) {
    const a = analysed[s] ?? null;
    if (s > paragraph.firstSentence) out.push(' ');
    out.push(
      <span
        key={s}
        id={`reader-s-${s}`}
        data-s={s}
        data-pending={a ? undefined : true}
        role="button"
        tabIndex={0}
        aria-expanded={open === s}
        onClick={() => onSentence(s)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          onSentence(s);
        }}
        className={cn(
          'cursor-pointer rounded-sm box-decoration-clone transition-colors duration-(--duration-micro)',
          open === s || speaking === s ? 'bg-surface-sunken' : 'hover:bg-hover',
          !a && 'font-serif text-fg-muted',
        )}
      >
        {a ? (
          <ColouredSentence text={a.tr} lang="tr" parts={coloured ? a.parts : null} />
        ) : (
          <span lang="en">{sentences[s]!.replace(/\s+/g, ' ')}</span>
        )}
      </span>,
    );
  }
  return <p data-p={index}>{out}</p>;
});
