// Boşluk doldurma (v0.5.2 "Çam" card, ADR 0066): a sentence with a blank and four
// choices from the user's own words, or a typed answer. Hints: the first letter and the
// sentence's Turkish. The sentence keeps its place; the result comes under it (ADR 0092): the
// right word with its meaning, and the word the user picked instead.
//
// v0.5.3 (ADR 0071): tapping a choice checks it at once (A3); a right pick suggests Zor and
// never moves the card to Öğrenildi (B2); from Öğrenildi the blank is typed only (the format
// ladder); a very slow right answer suggests Zor (B6).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AnswerCheck, checkAnswer, raisedRating, suggestRating } from '@/domain/answerCheck';
import { type ClozeChoice, pickClozeChoices } from '@/domain/clozeChoices';
import { cardFormat } from '@/domain/formatLadder';
import { firstLetterHint } from '@/domain/recognition';
import { LeechHint } from '@/features/leech';
import { useClozeAnswerMode } from './answerMode';
import type { KindProps } from './kinds';
import {
  AnswerInput,
  CardActions,
  CardTextButton,
  FirstLetter,
  ResultField,
  ResultMeaning,
} from './ProductionStudy';
import { RatingBar } from './RatingBar';
import { BackExtras, BackRegion, BlankSentence, CardSurface } from './StudyCards';
import { useStructure } from './useStructure';
import { loadChoiceCandidates, meaningOf } from './study';
import { checkTypedAnswer } from './typedCheck';

/** undefined while loading; null when the collection is too small for choices. */
function useChoices(kp: KindProps): ClozeChoice[] | null | undefined {
  const { view } = kp;
  const [choices, setChoices] = useState<ClozeChoice[] | null | undefined>(undefined);
  const answer = view.cloze?.answer ?? view.note.term;
  const pos = view.sense?.pos ?? null;
  const meaning = view.sense ? meaningOf(view.sense) : null;
  const seed = `${view.card.id}:${view.card.reps}`;
  useEffect(() => {
    let live = true;
    void loadChoiceCandidates().then((pool) => {
      if (!live) return;
      // The pool holds the note's own term too; pickClozeChoices drops it by spelling.
      const others = pool.filter((c) => c.term.toLowerCase() !== view.note.term.toLowerCase());
      setChoices(pickClozeChoices({ term: answer, pos, meaning }, others, seed));
    });
    return () => {
      live = false;
    };
  }, [answer, pos, meaning, seed, view.note.term]);
  return choices;
}

interface Result {
  check: AnswerCheck;
  /** Index of the picked choice (choice mode). */
  picked: number | null;
}

export function ClozeStudy(kp: KindProps) {
  const { view, speech, revealed, onReveal, onAnswer, ratingRef, frame, slow, knew } = kp;
  const { t } = useTranslation();
  const choices = useChoices(kp);
  // "Yazarak cevapla" is remembered on this device (v0.5 İP9); choices are the default.
  const [answerMode, setAnswerMode] = useClozeAnswerMode();
  const typing = answerMode === 'type';
  const setTyping = (f: (v: boolean) => boolean) => setAnswerMode(f(typing) ? 'type' : 'choose');
  const checking = useRef(false);
  const structure = useStructure(view);
  const [typed, setTyped] = useState('');
  const [hintShown, setHintShown] = useState(false);
  const [trShown, setTrShown] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const cloze = view.cloze!;
  const sentence = view.sentence;
  // B2 format ladder: a card at Öğrenildi or above is answered by typing only.
  const choicesAllowed = cardFormat(view.card).choicesAllowed;
  const typingMode = typing || choices === null || !choicesAllowed;

  const checkTyped = async (answer: string): Promise<AnswerCheck> => {
    const a = await checkTypedAnswer(answer, view, cloze.answer);
    const b = checkAnswer(answer, view.note.term);
    // The base form ("reopen" where the sentence has "reopened") is almost right.
    return a.verdict !== 'correct' && a.verdict !== 'synonym' && b.verdict === 'correct'
      ? { ...a, verdict: 'close' }
      : a;
  };

  /** An empty answer is "Bilmiyorum, göster". */
  const submit = (answer: string, viaKeyboard = false) => {
    if (checking.current) return;
    checking.current = true;
    void checkTyped(answer).then((check) => {
      if (onReveal(viaKeyboard, 'typed')) setResult({ check, picked: null });
      checking.current = false;
    });
  };

  /** A tap on a choice checks it at once (A3: no separate "Kontrol et"). */
  const choose = (i: number) => {
    if (!choices || result || !onReveal(false, 'choice')) return;
    const right = choices[i]!.correct;
    setResult({
      check: { verdict: right ? 'correct' : 'wrong', distance: right ? 0 : 1, expected: cloze.answer, typed: choices[i]!.term },
      picked: i,
    });
  };

  if (!revealed) {
    return frame(
      <CardSurface className="min-h-full flex-1" testId="study-front">
        <div className="flex flex-col gap-4">
          <BlankSentence before={cloze.before} answer={cloze.answer} after={cloze.after} filled={false} />
          {trShown && sentence?.tr && (
            <p lang="tr" className="text-body text-fg-muted">
              {sentence.tr}
            </p>
          )}
          {hintShown && <FirstLetter hint={firstLetterHint(cloze.answer)} />}
          <LeechHint view={view} />
        </div>
        <CardActions>
          {!hintShown && (
            <CardTextButton onClick={() => setHintShown(true)}>{t('study.firstLetter')}</CardTextButton>
          )}
          {sentence?.tr && !trShown && (
            <CardTextButton onClick={() => setTrShown(true)}>{t('study.cloze.showTr')}</CardTextButton>
          )}
          {typingMode && (
            <CardTextButton onClick={() => submit('')}>{t('study.dontKnow')}</CardTextButton>
          )}
          {choices !== null && choicesAllowed && (
            <CardTextButton tone="muted" onClick={() => setTyping((v) => !v)}>
              {typing ? t('study.cloze.chooseInstead') : t('study.cloze.typeInstead')}
            </CardTextButton>
          )}
        </CardActions>
      </CardSurface>,
      typingMode ? (
        <AnswerInput
          value={typed}
          onChange={setTyped}
          onSubmit={(viaKeyboard) => submit(typed, viaKeyboard)}
          placeholder={t('study.cloze.typeAnswer')}
          autoFocus={typing}
        />
      ) : (
        <div
          role="group"
          aria-label={t('study.cloze.choices')}
          // Two in a row; one when the text is large. The room is kept while the words load.
          className="grid min-h-33 grid-cols-[repeat(auto-fit,minmax(min(100%,max(8.75rem,50%_-_0.625rem)),1fr))] gap-2.5"
        >
          {choices?.map((c, i) => (
            <button
              key={c.term}
              type="button"
              data-testid="cloze-choice"
              onClick={() => choose(i)}
              className="min-h-15 min-w-0 rounded-[1.875rem] bg-field px-1.5 py-1.5 font-serif text-lead wrap-break-word text-ink transition-[background-color,transform] duration-(--duration-micro) ease-standard hover:bg-field-hover motion-safe:active:scale-[0.98]"
            >
              <span lang="en">{c.term}</span>
            </button>
          ))}
        </div>
      ),
    );
  }

  const r = result ?? { check: checkAnswer('', cloze.answer), picked: null };
  const choice = r.picked !== null;
  const suggested = suggestRating(r.check.verdict, hintShown, { choice, slow });
  const pickedWrong =
    r.picked !== null && choices && !choices[r.picked]!.correct ? choices[r.picked]! : null;
  const right = r.check.verdict === 'correct' || r.check.verdict === 'synonym';
  return frame(
    <BackRegion>
      <CardSurface className="min-h-full flex-1" testId="study-back">
        <div className="flex flex-col gap-5">
          <BlankSentence
            before={cloze.before}
            answer={cloze.answer}
            after={cloze.after}
            filled
            parts={structure.parts}
          />
          <ResultField
            view={view}
            speech={speech}
            check={r.check}
            after={
              pickedWrong && (
                <p className="text-ui text-fg-muted">
                  {t('study.cloze.pickedWord')}{' '}
                  <span lang="en" data-choice="picked" className="font-serif text-title text-ink">
                    {pickedWrong.term}
                  </span>
                  {pickedWrong.meaning && <span className="text-fg"> = {pickedWrong.meaning}</span>}
                </p>
              )
            }
          >
            <ResultMeaning view={view} speech={speech} structure={structure} />
          </ResultField>
        </div>
      </CardSurface>
      <BackExtras view={view} speech={speech} />
    </BackRegion>,
    <RatingBar
      ref={ratingRef}
      knew={knew}
      onAnswer={onAnswer}
      suggested={suggested}
      raise={raisedRating(r.check.verdict, hintShown, { choice, slow })}
      reason={choice && right ? t('study.choiceHint') : null}
    />,
    t('study.scrollCard'),
  );
}
