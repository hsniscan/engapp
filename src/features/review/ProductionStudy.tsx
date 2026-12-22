// Üretim (Türkçe → İngilizce; v0.5.2 "Çam" card, ADR 0066): the Turkish
// meaning and the sentence with a blank; the user types the
// English, or asks for the first letter, or gives up. The question keeps its place; the result
// comes under it in the pale field (ADR 0092): the right word, and the letters that differ.
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CardView } from '@/data';
import { type AnswerCheck, checkAnswer, diffLetters, raisedRating, suggestRating } from '@/domain/answerCheck';
import { cardFormat } from '@/domain/formatLadder';
import type { SentencePart } from '@/domain/sentenceParts';
import { LeechHint } from '@/features/leech';
import { Button, cn, Icon, type IconName } from '@/ui';
import { useProductionAnswerMode } from './answerMode';
import {
  Ipa,
  OwnSentence,
  Sentence,
  SentenceOrigin,
  SentenceTr,
  type SpeakProps,
  SpeakSentence,
} from './CardFaces';
import type { KindProps } from './kinds';
import { ShowAnswer } from './ShowAnswer';
import { RatingBar } from './RatingBar';
import {
  AnswerField,
  BackExtras,
  BackRegion,
  BlankSentence,
  CardSurface,
  FitTerm,
  MeaningHead,
  PosBadge,
} from './StudyCards';
import { SentenceActions, StructuredText } from './structure';
import { blankSpan, meaningOf } from './study';
import { checkTypedAnswer } from './typedCheck';
import { type Structure, useStructure } from './useStructure';

/** The typed-answer row pinned above the keyboard: field and "Kontrol et". */
export function AnswerInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  /** `viaKeyboard`: Enter in the field (a key, not a tap: domain/tapGuard.ts). */
  onSubmit: (viaKeyboard: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  // Enter submits through a click the browser makes up; only a real one has a click count.
  const tapped = useRef(false);
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const viaKeyboard = !tapped.current;
        tapped.current = false;
        if (value.trim()) onSubmit(viaKeyboard);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input
        ref={ref}
        id={id}
        type="text"
        lang="en"
        inputMode="text"
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        data-testid="answer-input"
        className="h-15 min-w-0 flex-[999_1_10.5rem] rounded-full border-2 border-transparent bg-field px-5 font-serif text-title text-fg transition-[border-color] duration-(--duration-micro) placeholder:font-sans placeholder:text-ui placeholder:text-fg-subtle focus:border-focus focus:outline-none"
      />
      <Button
        type="submit"
        size="lg"
        disabled={!value.trim()}
        className="grow"
        onClick={(e) => {
          tapped.current = e.detail > 0;
        }}
      >
        {t('study.check')}
      </Button>
    </form>
  );
}

/** The card's sentence with the term left out (or filled in), or null without a usable span. */
function CardBlankSentence({
  view,
  filled,
  parts,
}: {
  view: CardView;
  filled: boolean;
  parts?: readonly SentencePart[] | null;
}) {
  const s = view.sentence;
  const span = blankSpan(view);
  if (!s || !span) return null;
  return (
    <div className="flex flex-col gap-2">
      <BlankSentence
        before={s.text.slice(0, span[0])}
        answer={s.text.slice(span[0], span[1])}
        after={s.text.slice(span[1])}
        filled={filled}
        parts={parts}
      />
      {s.tr && (
        <p lang="tr" className={cn('text-ui text-wrap', parts ? 'text-fg' : 'text-fg-muted')}>
          {parts ? <StructuredText text={s.tr} lang="tr" parts={parts} /> : s.tr}
        </p>
      )}
    </div>
  );
}

const verdictIcon: Record<AnswerCheck['verdict'], IconName | null> = {
  correct: 'check',
  synonym: 'check',
  close: null,
  wrong: null,
  skipped: null,
};

export function VerdictLine({
  check,
}: {
  check: Pick<AnswerCheck, 'verdict' | 'distance'> & Partial<Pick<AnswerCheck, 'otherWord'>>;
}) {
  const { t } = useTranslation();
  const icon = verdictIcon[check.verdict];
  const text = check.otherWord
    ? t('study.result.otherWord', { word: check.otherWord })
    : check.verdict === 'close'
      ? t('study.result.close', { count: check.distance })
      : check.verdict === 'synonym'
        ? t('modes.typed.synonym')
        : t(`study.result.${check.verdict}`);
  return (
    <span
      role="status"
      data-verdict={check.verdict}
      className="flex items-center gap-2 text-lead font-semibold text-fg"
    >
      {icon && <Icon name={icon} size={20} strokeWidth={2} />}
      {text}
    </span>
  );
}

/**
 * The result of a checked answer, in the same pale field as the meaning of a word card (ADR
 * 0092): what the check says, the right word with its speaker, then `children` (the meaning),
 * and last what the learner answered. Letters are marked only when the answer was close; a wrong
 * word is shown whole and struck through, a synonym whole and plain.
 */
export function ResultField({
  view,
  speech,
  check,
  unchecked = false,
  withPos = true,
  children,
  after,
}: {
  view: CardView;
  speech: SpeakProps;
  check: AnswerCheck;
  /** Shown without a check ("aklımdan"): only the word. */
  unchecked?: boolean;
  withPos?: boolean;
  children?: ReactNode;
  after?: ReactNode;
}) {
  const { t } = useTranslation();
  const { note } = view;
  const marked = check.verdict === 'close';
  const ops = marked ? diffLetters(check.typed, check.expected) : [];
  const showTyped = !unchecked && !after && !!check.typed && check.verdict !== 'correct';
  // The sentence has another form of the word ("reopened"): the word itself is named too.
  const otherForm = check.expected.toLowerCase() !== note.term.toLowerCase();
  return (
    <AnswerField label={t('study.result.label')}>
      {!unchecked && <VerdictLine check={check} />}
      <div data-reveal className="flex w-full flex-col gap-1.5">
        {check.verdict === 'synonym' && (
          <span className="text-ui text-fg-muted">{t('modes.typed.synonymNote')}</span>
        )}
        <FitTerm
          term={check.expected}
          size="result"
          speech={speech}
          data-testid="right-answer"
          data-answer={check.expected}
        >
          {marked ? (
            <>
              <span className="sr-only">{check.expected}</span>
              <span aria-hidden="true">
                {ops.map((o, i) =>
                  o.kind === 'same' ? (
                    <span key={i}>{o.ch}</span>
                  ) : o.kind === 'extra' ? null : (
                    <span
                      key={i}
                      data-diff="right"
                      className="underline decoration-2 underline-offset-[0.18em]"
                    >
                      {o.expected}
                    </span>
                  ),
                )}
              </span>
            </>
          ) : (
            check.expected
          )}
        </FitTerm>
        <div className="flex flex-wrap items-baseline gap-x-2.5 empty:hidden">
          {otherForm && (
            <span lang="en" className="font-serif text-lead text-ink">
              {note.term}
            </span>
          )}
          <Ipa ipa={note.ipa} />
          {withPos && <PosBadge view={view} />}
        </div>
      </div>
      {children}
      {showTyped && (
        <p className="flex flex-wrap items-baseline gap-x-2.5 text-ui text-fg-muted">
          {t('study.result.yours')}
          <span lang="en" className="min-w-0 font-serif text-title wrap-break-word text-ink">
            <span className="sr-only">{check.typed}</span>
            <span aria-hidden="true">
              {marked
                ? ops.map((o, i) =>
                    o.kind === 'same' ? (
                      <span key={i}>{o.ch}</span>
                    ) : o.kind === 'missing' ? null : (
                      <span key={i} data-diff="wrong" className="text-danger-text line-through decoration-2">
                        {o.typed}
                      </span>
                    ),
                  )
                : (
                    <span className={check.verdict === 'wrong' ? 'line-through decoration-1' : undefined}>
                      {check.typed}
                    </span>
                  )}
            </span>
          </span>
        </p>
      )}
      {after}
    </AnswerField>
  );
}

/** The meaning of the word inside a result (Boşluk, Dikte). */
export function ResultMeaning({
  view,
  speech,
  structure,
}: {
  view: CardView;
  speech?: SpeakProps;
  structure: Structure;
}) {
  const { parts, toggle } = structure;
  const { sense, sentence } = view;
  return (
    <div className="flex flex-col items-start gap-1.5">
      {sense && (
        <p lang="tr" data-reveal className="text-heading font-semibold wrap-break-word text-ink">
          {meaningOf(sense)}
        </p>
      )}
      {sense?.gloss_en && (
        <p lang="en" className="font-serif text-ui text-fg-muted">
          {sense.gloss_en}
        </p>
      )}
      {sentence?.tr && (
        <p lang="tr" className={cn('text-body text-wrap', parts ? 'text-fg' : 'text-fg-muted')}>
          {parts ? <StructuredText text={sentence.tr} lang="tr" parts={parts} /> : sentence.tr}
        </p>
      )}
      <SentenceActions>
        {sentence && speech && <SpeakSentence text={sentence.text} speech={speech} />}
        {toggle}
      </SentenceActions>
    </div>
  );
}

/** "İlk harfi göster" / "Bilmiyorum" / "Türkçesini göster": a quiet text button on the card. */
export function CardTextButton({
  children,
  onClick,
  disabled,
  tone = 'accent',
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'accent' | 'muted';
  testId?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'min-h-11 rounded-full px-3 text-ui transition-colors duration-(--duration-micro) hover:bg-hover disabled:opacity-45',
        tone === 'accent' ? 'font-medium text-accent-text' : 'text-fg-muted hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

/** The quiet helps of a question, at the foot of the card. */
export function CardActions({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex flex-wrap justify-center gap-x-1 pt-4">{children}</div>;
}

export function ProductionStudy({
  view,
  speech,
  revealed,
  onReveal,
  onAnswer,
  ratingRef,
  showRef,
  frame,
  slow,
  knew,
}: KindProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [hintShown, setHintShown] = useState(false);
  // B2 format ladder: from Öğrenildi the blanked sentence is a hint, not part of the question.
  const [sentenceShown, setSentenceShown] = useState(false);
  const [check, setCheck] = useState<AnswerCheck | null>(null);
  const [mode, setMode] = useProductionAnswerMode();
  const checking = useRef(false);
  const structure = useStructure(view);
  const { card, note } = view;
  // "Aklımdan" (no typing): the answer is shown and rated without a check.
  const flip = mode === 'flip';
  const sentenceAsHint = cardFormat(card).sentenceAsHint && !!view.sentence && !!blankSpan(view);
  const usedHint = hintShown || (sentenceAsHint && sentenceShown);

  const submit = (answer: string, viaKeyboard = false) => {
    if (checking.current) return;
    checking.current = true;
    void checkTypedAnswer(answer, view).then((c) => {
      if (onReveal(viaKeyboard, 'typed')) setCheck(c);
      checking.current = false;
    });
  };

  if (!revealed) {
    return frame(
      <CardSurface className="min-h-full flex-1" testId="study-front">
        <div className="flex flex-col gap-5">
          <MeaningHead view={view} />
          {(!sentenceAsHint || sentenceShown) && <CardBlankSentence view={view} filled={false} />}
          {hintShown && view.hint && <FirstLetter hint={view.hint} />}
          <LeechHint view={view} />
        </div>
        <CardActions>
          {view.hint && !hintShown && (
            <CardTextButton onClick={() => setHintShown(true)}>{t('study.firstLetter')}</CardTextButton>
          )}
          {sentenceAsHint && !sentenceShown && (
            <CardTextButton testId="sentence-hint" onClick={() => setSentenceShown(true)}>
              {t('study.showSentence')}
            </CardTextButton>
          )}
          {!flip && (
            <CardTextButton onClick={() => submit('')}>{t('study.dontKnow')}</CardTextButton>
          )}
          <CardTextButton
            tone="muted"
            testId="answer-mode-toggle"
            onClick={() => setMode(flip ? 'type' : 'flip')}
          >
            {flip ? t('modes.typed.typeInstead') : t('modes.typed.flipInstead')}
          </CardTextButton>
        </CardActions>
      </CardSurface>,
      flip ? (
        <ShowAnswer
          ref={showRef}
          hint={t('modes.typed.flipHint')}
          onShow={(viaKeyboard) => onReveal(viaKeyboard, 'flip')}
        />
      ) : (
        <AnswerInput
          value={typed}
          onChange={setTyped}
          onSubmit={(viaKeyboard) => submit(typed, viaKeyboard)}
          placeholder={t('study.typeAnswer')}
          autoFocus
        />
      ),
    );
  }

  // Shown without a check ("aklımdan", Space on a keyboard, undo): no verdict and no
  // suggestion in "aklımdan"; otherwise treated as "Bilmiyorum".
  const result = check ?? checkAnswer('', note.term);
  const unchecked = flip && !check;
  // A self-rated ("aklımdan") answer is "Bildim" / "Bilemedim"; a checked one goes on with "Devam".
  const suggested = unchecked ? null : suggestRating(result.verdict, usedHint, { slow });
  return frame(
    <BackRegion>
      <CardSurface className="min-h-full flex-1" testId="study-back">
        <div className="flex flex-col gap-5">
          <MeaningHead view={view} />
          <CardBlankSentence view={view} filled parts={structure.parts} />
          <ResultField
            view={view}
            speech={speech}
            check={result}
            unchecked={unchecked}
            withPos={false}
          >
            <div className="flex flex-col items-start gap-1 empty:hidden">
              {view.sense?.gloss_en && (
                <p lang="en" className="font-serif text-ui text-fg-muted">
                  {view.sense.gloss_en}
                </p>
              )}
              {view.sentence && (
                <>
                  <SentenceOrigin sentence={view.sentence} />
                  {/* A sentence that could not be blanked is shown here, after the answer. */}
                  {!blankSpan(view) && (
                    <>
                      <Sentence
                        sentence={view.sentence.text}
                        span={null}
                        term={view.note.term}
                        parts={structure.parts}
                      />
                      <SentenceTr
                        key={view.sentence.text}
                        sentence={view.sentence}
                        parts={structure.parts}
                      />
                    </>
                  )}
                  <SentenceActions>
                    <SpeakSentence text={view.sentence.text} speech={speech} />
                    {structure.toggle}
                  </SentenceActions>
                </>
              )}
            </div>
          </ResultField>
          <OwnSentence view={view} speech={speech} />
        </div>
      </CardSurface>
      <BackExtras view={view} speech={speech} />
    </BackRegion>,
    <RatingBar
      ref={ratingRef}
      knew={knew}
      onAnswer={onAnswer}
      suggested={suggested}
      raise={raisedRating(result.verdict, usedHint, { slow })}
    />,
    t('study.scrollCard'),
  );
}

export function FirstLetter({ hint }: { hint: string }) {
  const { t } = useTranslation();
  return (
    <p className="font-serif text-heading tracking-[0.18em] text-fg-muted" data-testid="first-letter">
      <span className="sr-only">{t('review.firstLetter')} </span>
      <span lang="en">{hint}</span>
    </p>
  );
}
