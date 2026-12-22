// The text itself (v0.5 İP1; ADR 0092, docs/design.md §4.13): paragraphs, sentences and
// words exactly as written, each word drawn by its mark (domain/readerView.ts). Every word is a
// real <button> (a tap target and a keyboard target), with one click handler on the container
// (event delegation: a 1 000-word text is a thousand buttons, not a thousand listeners).
// Keyboard: one Tab stop per sentence (its first marked word, else its first word, a roving
// tabindex), ←/→ move word by word, Home/End jump to the sentence's ends. A marked word says
// what it is to a screen reader ("yeni kelime") through aria-describedby. With "Renkler" on
// (decision 0095) the parts of each sentence are coloured instead and the marks rest.
import { memo, type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReaderView, WordMark } from '@/domain/readerView';
import type { ReaderParagraph, TokenizedText } from '@/domain/readerTokens';
import type { AnalysedSentence } from '@/domain/sentenceParts';
import { ColouredSentence } from '@/features/sentence';
import { cn } from '@/ui';
import { splitGap } from './glue';
import { MARK_CLASS, MARK_DESCRIPTION_ID, SELECTED_CLASS, SELECTED_INLINE_CLASS } from './marks';

export interface Selection {
  /** Tokens [first, end) in one sentence. */
  first: number;
  end: number;
}

interface Props {
  body: string;
  text: TokenizedText;
  view: ReaderView | null;
  highlight: boolean;
  selection: Selection | null;
  /** The sentence being read aloud. */
  speaking: number | null;
  onWord: (token: number) => void;
  /** Tokens of a story's target words (İP8): drawn in bold. */
  targets?: ReadonlySet<number>;
  /** "Renkler": per sentence, its parts; the word marks rest (decision 0095). Null = off. */
  coloured?: readonly (AnalysedSentence | null)[] | null;
  /** The sentence whose Cümle view is open, softly marked. */
  marked?: number | null;
  /** Text size ("Yazı boyutu"): scale of the 21 px reading size, 1 = normal. */
  fontScale?: number;
}

const wordAt = (root: HTMLElement, i: number) =>
  root.querySelector<HTMLElement>(`[data-t="${i}"]`);

/** Moves the roving tab stop of a sentence to `el` and focuses it. */
function focusWord(root: HTMLElement, el: HTMLElement) {
  const s = el.closest<HTMLElement>('[data-s]');
  s?.querySelectorAll<HTMLElement>('[data-t][tabindex="0"]').forEach((b) => {
    if (b !== el) b.tabIndex = -1;
  });
  // A sentence left behind keeps one stop: its first word.
  const prev = root.ownerDocument.activeElement;
  if (prev instanceof HTMLElement && prev.dataset.t && prev !== el) {
    const ps = prev.closest<HTMLElement>('[data-s]');
    if (ps && ps !== s && !ps.querySelector('[data-t][tabindex="0"]')) prev.tabIndex = 0;
  }
  el.tabIndex = 0;
  el.focus();
}

export function ReaderBody({
  body,
  text,
  view,
  highlight,
  selection,
  speaking,
  onWord,
  targets,
  coloured = null,
  marked = null,
  fontScale = 1,
}: Props) {
  const { t } = useTranslation();
  const pick = (e: MouseEvent<HTMLElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-t]');
    if (!el) return;
    e.preventDefault();
    onWord(Number(el.dataset.t));
  };
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (!el.dataset.t) return;
    const root = e.currentTarget;
    const i = Number(el.dataset.t);
    // In a coloured part a word is a span: Enter and Space are its click.
    if ((e.key === 'Enter' || e.key === ' ') && !(el instanceof HTMLButtonElement)) {
      e.preventDefault();
      onWord(i);
      return;
    }
    let to: HTMLElement | null = null;
    if (e.key === 'ArrowRight') to = wordAt(root, i + 1);
    else if (e.key === 'ArrowLeft') to = wordAt(root, i - 1);
    else if (e.key === 'Home' || e.key === 'End') {
      const words = el.closest('[data-s]')?.querySelectorAll<HTMLElement>('[data-t]');
      to = words ? (e.key === 'Home' ? words[0] : words[words.length - 1]) ?? null : null;
    } else return;
    e.preventDefault();
    if (to) focusWord(root, to);
  };
  return (
    <div
      className="flex flex-col gap-5 font-serif text-reading text-fg [overflow-wrap:anywhere]"
      lang="en"
      style={fontScale === 1 ? undefined : { fontSize: `calc(var(--text-reading) * ${fontScale})` }}
      data-testid="reader-text"
      onClick={pick}
      onKeyDown={move}
    >
      {text.paragraphs.map((p, i) => (
        <Paragraph
          key={i}
          index={i}
          body={body}
          text={text}
          paragraph={p}
          view={view}
          highlight={highlight}
          targets={targets}
          selection={selection && inParagraph(text, p, selection.first) ? selection : null}
          speaking={sentenceIn(p, speaking)}
          marked={sentenceIn(p, marked)}
          coloured={coloured}
        />
      ))}
      <span id={MARK_DESCRIPTION_ID.new} className="sr-only">
        {t('reader.mark.new')}
      </span>
      <span id={MARK_DESCRIPTION_ID.fresh} className="sr-only">
        {t('reader.mark.fresh')}
      </span>
      <span id={MARK_DESCRIPTION_ID.learning} className="sr-only">
        {t('reader.mark.learning')}
      </span>
      <span id={MARK_DESCRIPTION_ID.consolidating} className="sr-only">
        {t('reader.mark.consolidating')}
      </span>
      <span id={MARK_DESCRIPTION_ID.target} className="sr-only">
        {t('reader.mark.target')}
      </span>
    </div>
  );
}

const sentenceIn = (p: ReaderParagraph, s: number | null) =>
  s !== null && s >= p.firstSentence && s < p.endSentence ? s : null;

const inParagraph = (text: TokenizedText, p: ReaderParagraph, token: number) => {
  const s = text.tokens[token]?.sentence;
  return s !== undefined && s >= p.firstSentence && s < p.endSentence;
};

interface ParagraphProps {
  index: number;
  body: string;
  text: TokenizedText;
  paragraph: ReaderParagraph;
  view: ReaderView | null;
  highlight: boolean;
  selection: Selection | null;
  speaking: number | null;
  marked: number | null;
  targets?: ReadonlySet<number>;
  coloured: readonly (AnalysedSentence | null)[] | null;
}

const describedBy = (mark: WordMark, target: boolean): string | undefined => {
  const ids = [
    target ? MARK_DESCRIPTION_ID.target : null,
    mark === 'plain' ? null : MARK_DESCRIPTION_ID[mark],
  ].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
};

const Paragraph = memo(function Paragraph({
  index,
  body,
  text,
  paragraph,
  view,
  highlight,
  selection,
  speaking,
  marked,
  targets,
  coloured,
}: ParagraphProps) {
  const out: React.ReactNode[] = [];
  for (let s = paragraph.firstSentence; s < paragraph.endSentence; s++) {
    const sen = text.sentences[s]!;
    // The sentence's Tab stop: its first marked word (or story word), else its first word.
    let stop = sen.firstToken;
    if (view)
      for (let i = sen.firstToken; i < sen.endToken; i++)
        if (view.marks[i] !== 'plain' || targets?.has(i)) {
          stop = i;
          break;
        }
    const parts = coloured?.[s]?.parts ?? null;
    const words: React.ReactNode[] = [];
    // A word button is an atomic inline, so a line may break right before or after it. The
    // punctuation glued to a word (an opening quote or bracket before it, a comma or closing
    // quote after it) goes into one nowrap group with the word, so `he says, "` never ends a
    // line with the quote of the next one.
    let group: React.ReactNode[] | null = null;
    let groupKey = 0;
    const flush = (trail: string) => {
      if (!group) return;
      if (trail) group.push(trail);
      words.push(
        <span key={`g${groupKey}`} className="whitespace-nowrap">
          {group}
        </span>,
      );
      group = null;
    };
    /** One word. In a coloured part it is an inline role="button", not a <button>: a button is
        one unbreakable box, and the punctuation after the part could start the next line. */
    const word = (i: number, inline: boolean) => {
      // What the word is (spoken even when the colours are off) and how it is drawn.
      const state = view ? view.marks[i]! : 'plain';
      const mark = highlight && !coloured ? state : 'plain';
      const selected = selection !== null && i >= selection.first && i < selection.end;
      const target = targets?.has(i) === true;
      const props = {
        'data-t': i,
        'data-mark': mark === 'plain' ? undefined : mark,
        'data-target': target || undefined,
        tabIndex: i === stop ? 0 : -1,
        'aria-describedby': describedBy(state, target),
        'aria-expanded': selected || undefined,
        className: cn(
          'inline cursor-pointer text-left whitespace-normal transition-colors duration-(--duration-micro)',
          selected ? (inline ? SELECTED_INLINE_CLASS : SELECTED_CLASS) : MARK_CLASS[mark],
          target && 'font-semibold',
        ),
      };
      const shown = text.tokens[i]!.text;
      return inline ? (
        <span key={i} role="button" {...props}>
          {shown}
        </span>
      ) : (
        <button key={i} type="button" {...props}>
          {shown}
        </button>
      );
    };
    if (parts) {
      words.push(
        <ColouredSentence
          key="c"
          text={body.slice(sen.start, sen.end)}
          lang="en"
          parts={parts}
          renderRun={(run, start) => {
            const from = sen.start + start;
            const end = from + run.length;
            const pieces: React.ReactNode[] = [];
            let at = from;
            for (let i = sen.firstToken; i < sen.endToken; i++) {
              const tok = text.tokens[i]!;
              if (tok.end <= from || tok.start >= end) continue;
              // A word cut by a part's edge ("mother-in-law") is drawn whole where it starts.
              if (tok.start < from) {
                at = tok.end;
                continue;
              }
              pieces.push(body.slice(at, tok.start), word(i, true));
              at = tok.end;
            }
            if (at < end) pieces.push(body.slice(at, end));
            return pieces;
          }}
        />,
      );
    } else {
      let at = sen.start;
      for (let i = sen.firstToken; i < sen.endToken; i++) {
        const tok = text.tokens[i]!;
        const [trail, middle, lead] = splitGap(body.slice(at, tok.start), group !== null);
        flush(trail);
        if (middle) words.push(middle);
        group = lead ? [lead] : [];
        groupKey = i;
        group.push(word(i, false));
        at = tok.end;
      }
      const [trail, middle, lead] = splitGap(body.slice(at, sen.end), true);
      flush(trail);
      if (middle + lead) words.push(middle + lead);
    }
    out.push(
      <span
        key={`s${s}`}
        id={`reader-s-${s}`}
        data-s={s}
        className={cn(
          'transition-colors duration-(--duration-micro)',
          marked === s ? 'rounded-sm bg-field box-decoration-clone py-1' : 'rounded-xs',
          speaking === s && marked !== s && 'bg-surface-sunken',
        )}
      >
        {words}
      </span>,
    );
    const next = text.sentences[s + 1];
    if (s + 1 < paragraph.endSentence && next)
      out.push(body.slice(sen.end, next.start).replace(/\s+/g, ' '));
  }
  return <p data-p={index}>{out}</p>;
});
