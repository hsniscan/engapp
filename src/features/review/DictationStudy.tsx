// Dikte (v0.5 İP9, ADR 0051): a shared example sentence is read aloud while the screen shows it
// with the term left out; the user types the word they heard. "Tekrar dinle" and "Yavaş dinle"
// replay it. The result shows the letter diff, the whole sentence and the word's meaning, and
// suggests a button; any button can still be chosen. Its own FSRS card: the answer never
// changes the word's stage.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSettings } from '@/data';
import { type AnswerCheck, checkAnswer, raisedRating, suggestRating } from '@/domain/answerCheck';
import { LeechHint } from '@/features/leech';
import { Button, cn } from '@/ui';
import type { KindProps } from './kinds';
import { AnswerInput, CardActions, CardTextButton, ResultField, ResultMeaning } from './ProductionStudy';
import { playPronunciation, prefetchPronunciations, usePronunciationBusy } from './pronunciation';
import { RatingBar } from './RatingBar';
import { useStructure } from './useStructure';
import { BackExtras, BackRegion, BlankSentence, CardSurface } from './StudyCards';

/** "Yavaş dinle": 70 % speed. */
export const SLOW_RATE = 0.7;

/** The page may start audio by itself only after the user touched it (autoplay rules). */
function mayAutoplay(): boolean {
  const ua = (globalThis.navigator as { userActivation?: { hasBeenActive?: boolean } } | undefined)
    ?.userActivation;
  return ua?.hasBeenActive === true;
}

function ListenButton({
  label,
  onPress,
  slow,
  primary,
}: {
  label: string;
  onPress: () => void;
  slow?: boolean;
  primary?: boolean;
}) {
  const { busy, run } = usePronunciationBusy();
  return (
    <Button
      variant={primary ? 'tonal' : 'secondary'}
      leadingIcon={slow ? 'slow' : 'speaker'}
      onClick={(e) => {
        e.stopPropagation();
        run(onPress);
      }}
      aria-busy={busy || undefined}
      className={cn('flex-auto', busy && 'motion-safe:animate-pulse')}
    >
      {label}
    </Button>
  );
}

export function DictationStudy({ view, speech, revealed, onReveal, onAnswer, ratingRef, frame, slow, knew }: KindProps) {
  const { t } = useTranslation();
  const voice = useLiveQuery(async () => (await getSettings()).voice, []) ?? 'en-US';
  const [typed, setTyped] = useState('');
  const [check, setCheck] = useState<AnswerCheck | null>(null);
  const autoplayed = useRef(false);
  const structure = useStructure(view);
  const cloze = view.cloze!;
  const sentence = view.sentence!;
  const { note } = view;

  const play = (slow = false) => {
    playPronunciation(sentence.text, voice, slow ? { rate: SLOW_RATE } : {});
  };

  // Fetch the sentence's audio now; read it once by itself when the page may play sound.
  useEffect(() => {
    prefetchPronunciations([sentence.text], voice);
  }, [sentence.text, voice]);
  useEffect(() => {
    if (revealed || autoplayed.current || !mayAutoplay()) return;
    autoplayed.current = true;
    playPronunciation(sentence.text, voice);
  }, [revealed, sentence.text, voice]);

  const submit = (answer: string, viaKeyboard = false) => {
    if (!onReveal(viaKeyboard, 'typed')) return;
    const a = checkAnswer(answer, cloze.answer);
    const b = checkAnswer(answer, note.term);
    // The base form ("reopen" where the sentence says "reopened") is almost right. No synonyms
    // here: the user heard one particular word.
    setCheck(a.verdict !== 'correct' && b.verdict === 'correct' ? { ...a, verdict: 'close' } : a);
  };

  const listenRow = (
    <div className="flex flex-wrap gap-2">
      <ListenButton primary label={t('modes.dictation.replay')} onPress={() => play(false)} />
      <ListenButton slow label={t('modes.dictation.slow')} onPress={() => play(true)} />
    </div>
  );

  if (!revealed) {
    return frame(
      <CardSurface className="min-h-full flex-1" testId="study-front">
        <div className="flex flex-col gap-5">
          <BlankSentence
            testId="dictation-sentence"
            before={cloze.before}
            answer={cloze.answer}
            after={cloze.after}
            filled={false}
          />
          {listenRow}
          <LeechHint view={view} />
        </div>
        <CardActions>
          <CardTextButton onClick={() => submit('')}>{t('study.dontKnow')}</CardTextButton>
        </CardActions>
      </CardSurface>,
      <AnswerInput
        value={typed}
        onChange={setTyped}
        onSubmit={(viaKeyboard) => submit(typed, viaKeyboard)}
        placeholder={t('modes.dictation.typeAnswer')}
        autoFocus
      />,
    );
  }

  const result = check ?? checkAnswer('', cloze.answer);
  const suggested = suggestRating(result.verdict, false, { slow });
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
          {listenRow}
          <ResultField view={view} speech={speech} check={result}>
            <ResultMeaning view={view} structure={structure} />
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
      raise={raisedRating(result.verdict, false, { slow })}
    />,
    t('study.scrollCard'),
  );
}
