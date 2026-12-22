// Practice round screen: the same frame, faces and two answers as the study session, and one
// quiet line that says the schedule does not change. Keyboard: Space flips,
// 1 = Bilemedim, 2 = Bildim.
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';
import { getSettings } from '@/data';
import type { PracticeResult } from '@/domain/practice';
import { parsePracticeParams } from '@/features/extra/links';
import { LeechHint } from '@/features/leech';
import { StudyClose } from '@/features/review/CloseRow';
import { ShowAnswer } from '@/features/review/ShowAnswer';
import {
  BackRegion,
  BlankSentence,
  CardSurface,
  MeaningHead,
  RecognitionBack,
  RecognitionFront,
  type StudyCardProps,
} from '@/features/review/StudyCards';
import { answerClass, answerIconClass } from '@/features/review/answerButtons';
import { StudyFrame } from '@/features/review/StudyFrame';
import { useSpeech } from '@/features/review/useSpeech';
import { requestSync } from '@/sync';
import { Button, buttonClasses, EmptyState, Icon, ProgressBar, Skeleton } from '@/ui';
import { HandsFreeScreen } from './HandsFreeScreen';
import { PracticeSummary } from './PracticeSummary';
import { usePracticeSession } from './usePracticeSession';

const KEY_SCOPE_IGNORE =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]';

/**
 * A new round for every navigation (also "Bir tur daha" to the same URL). `mode=audio` is the
 * hands-free listening round ("Eller serbest", v0.5 İP9).
 */
export function PracticeRoute() {
  const location = useLocation();
  const [search] = useSearchParams();
  if (search.get('mode') === 'audio') return <HandsFreeScreen key={location.key} />;
  return <PracticeScreen key={location.key} />;
}

export function PracticeScreen() {
  const { t } = useTranslation();
  const [search] = useSearchParams();
  const searchKey = search.toString();
  const params = useMemo(() => parsePracticeParams(new URLSearchParams(searchKey)), [searchKey]);
  const session = usePracticeSession(params);
  const { state } = session;
  const settings = useLiveQuery(() => getSettings(), []);
  const speech = useSpeech(settings?.voice ?? 'en-US');
  const showRef = useRef<HTMLButtonElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<'answers' | 'show' | null>(null);

  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  const cardId = state.view?.card.id ?? null;
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === 'answers') groupRef.current?.focus();
    else if (target === 'show') showRef.current?.focus();
  }, [state.flipped, cardId, state.round.answers.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(KEY_SCOPE_IGNORE)) return;
      const s = stateRef.current;
      if (e.key === ' ' || e.code === 'Space') {
        // "Cevabı göster" is the shortcut itself (a native click would count as a tap, tapGuard).
        const control = target?.closest('button, a');
        if (control && control !== showRef.current) return;
        e.preventDefault();
        if (s.phase === 'card' && !s.flipped && session.flip('key')) focusAfter.current = 'answers';
      } else if ((e.key === '1' || e.key === '2') && s.phase === 'card' && s.flipped) {
        e.preventDefault();
        if (session.answer(e.key === '1' ? 'unknown' : 'known', 'key')) focusAfter.current = 'show';
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  // Practice logs sync like everything else; push them soon after the round.
  useEffect(() => {
    if (state.phase === 'done') void session.settled().then(() => requestSync(0));
  }, [state.phase, session]);

  const top = (progress?: ReactNode) => (
    <div className="safe-top pb-2">
      <div className="flex min-h-14 items-center gap-3">
        <StudyClose />
        {progress}
      </div>
    </div>
  );

  if (state.phase === 'loading') {
    return (
      <StudyFrame
        top={top()}
        footer={
          <Button size="lg" fullWidth disabled className="h-16">
            {t('review.showAnswer')}
          </Button>
        }
      >
        <h1 className="sr-only">{t('practice.title')}</h1>
        <p className="sr-only" role="status">
          {t('common.loading')}
        </p>
        <div className="flex flex-col gap-4 px-2 pt-[clamp(0.5rem,20vh_-_4rem,6.5rem)]">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="w-56" />
        </div>
      </StudyFrame>
    );
  }

  if (state.phase === 'empty') {
    return (
      <StudyFrame top={top()}>
        <h1 className="sr-only">{t('practice.title')}</h1>
        <EmptyState
          pageTitle
          title={t('practice.empty')}
          action={
            <Link to="/study/more" className={buttonClasses({ size: 'lg' })}>
              {t('practice.backToMore')}
            </Link>
          }
        />
      </StudyFrame>
    );
  }

  if (state.phase === 'done') {
    return (
      <PracticeSummary
        round={state.round}
        views={session.views}
        timeMs={session.timeMs()}
        params={params}
      />
    );
  }

  const view = state.view!;
  const answered = state.round.answers.length;
  const total = answered + state.round.queue.length;
  const speak = {
    available: speech.available,
    onSpeak: () => speech.speak(view.note.term),
    speakText: speech.speak,
  };
  const choose = (result: PracticeResult, keyboard: boolean) => {
    if (session.answer(result) && keyboard) focusAfter.current = 'show';
  };

  const progress = (
    <>
      <ProgressBar
        value={answered}
        max={Math.max(1, total)}
        size="md"
        className="ml-1.5"
        label={t('a11y.progress')}
        valueText={t('review.progress', { done: answered, total })}
      />
      <span aria-hidden="true" className="tabular shrink-0 text-ui text-fg-muted">
        {answered} / {total}
      </span>
    </>
  );
  const flip = (keyboard: boolean) => {
    if (session.flip() && keyboard) focusAfter.current = 'answers';
  };

  return (
    <StudyFrame
      top={top(progress)}
      scrollLabel={state.flipped ? t('study.scrollCard') : undefined}
      footer={
        state.flipped ? (
          <div
            ref={groupRef}
            tabIndex={-1}
            role="group"
            aria-label={t('practice.group')}
            className="@container flex gap-2.5 outline-none"
          >
            <Button
              variant="tonal"
              className={answerClass}
              onClick={(e) => choose('unknown', e.detail === 0)}
            >
              <Icon name="x" size={21} strokeWidth={2} className={answerIconClass} />
              {t('practice.dontKnow')}
            </Button>
            <Button className={answerClass} onClick={(e) => choose('known', e.detail === 0)}>
              <Icon name="check" size={21} strokeWidth={2} className={answerIconClass} />
              {t('practice.know')}
            </Button>
          </div>
        ) : (
          <ShowAnswer
            ref={showRef}
            hint={state.repeat ? t('practice.repeat') : t('practice.badge')}
            onShow={flip}
          />
        )
      }
    >
      <h1 className="sr-only">{t('practice.title')}</h1>
      <div
        key={`${view.card.id}:${answered}`}
        data-card-type={view.card.card_type}
        data-flipped={state.flipped}
        className="contents"
      >
        {state.flipped ? (
          <BackRegion>
            <p className="sr-only" role="status">
              {t('study.answerShown')}
            </p>
            <RecognitionBack view={view} speech={speak} />
          </BackRegion>
        ) : (
          <PracticeFront view={view} speech={speak} onFlip={() => flip(false)} />
        )}
      </div>
    </StudyFrame>
  );
}

/** The question side: the same faces as the study session; nothing is typed in practice. */
function PracticeFront({ view, speech, onFlip }: StudyCardProps & { onFlip: () => void }) {
  const { t } = useTranslation();
  const { card, note, sense, cloze, hint } = view;
  const asksWord =
    note.term_type !== 'contrast' &&
    !!sense &&
    (card.card_type === 'production' || (card.card_type === 'cloze' && !!cloze));
  if (!asksWord) return <RecognitionFront view={view} speech={speech} onFlip={onFlip} />;
  return (
    <CardSurface onClick={onFlip} className="min-h-full flex-1" testId="study-front">
      <div className="flex flex-col gap-5 pb-6">
        <MeaningHead view={view} />
        {card.card_type === 'cloze' && cloze ? (
          <BlankSentence
            before={cloze.before}
            answer={cloze.answer}
            after={cloze.after}
            filled={false}
          />
        ) : (
          hint && (
            <p className="font-serif text-heading tracking-[0.18em] text-fg-muted">
              <span className="sr-only">{t('review.firstLetter')} </span>
              <span lang="en">{hint}</span>
            </p>
          )
        )}
        <LeechHint view={view} />
      </div>
    </CardSurface>
  );
}
