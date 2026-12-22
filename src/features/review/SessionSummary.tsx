// End of a study session (decision 0092, sample "Bitti"): the whole screen is the night block.
// A headline that is true for the day, how many words were remembered, what comes next, the
// words that were hard, and one button. "Bugünlük bu kadar" only when today's words are really
// finished; a deck, another study mode or tomorrow's cards end with "Bu tur bitti".
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { addExtraNew, getMoreStudyOverview, getSettings, getStreakSummary, logError } from '@/data';
import { DEFAULT_LEARN_AHEAD_MS } from '@/domain/queue';
import { MAX_HARD_WORDS, sessionEnd, sessionRecall } from '@/domain/sessionResult';
import { STUDY_MODE_CARD_TYPES, type StudyMode } from '@/domain/studyMode';
import { possessiveAccusativeSuffix } from '@/domain/trSuffix';
import { extraNewMode, extraNewSteps } from '@/features/extra/links';
import { nextDueText } from '@/features/home/nextDueText';
import { cfgOf, getNextDue } from '@/features/home/queries';
import { useNow } from '@/features/settings/useNow';
import { Icon, Spinner, toast } from '@/ui';
import { EndScreen, endPrimaryButton, endTextButton } from './EndScreen';
import { durationText } from './intervalText';
import { meaningOf, stageChanges } from './study';
import { useStudyTick } from './studyClock';
import { getTodayStudy } from './studyModes';
import type { SessionAnswer, SessionStart } from './useReviewSession';

export interface SessionSummaryProps {
  answers: readonly SessionAnswer[];
  start: SessionStart | null;
  /** Resolves when all answers are stored, so streak and next-due figures are final. */
  settled: () => Promise<void>;
  canUndo: boolean;
  onUndo: () => void;
  /** Words whose recognition card reached Öğrenildi with this session's answers (spec 5.2). */
  learnedToday?: number;
  /** The session's study mode (absent: mixed or tomorrow's cards). */
  studyMode?: StudyMode;
  /** Not the day's own study: a deck's words, or tomorrow's cards. */
  extra?: boolean;
  /** The leech / "mixed it up?" line of the last answer. */
  notice?: ReactNode;
}

/** The day after this session, read once every answer is stored. */
async function loadDay() {
  try {
    const [today, streak, next, settings] = await Promise.all([
      getTodayStudy(),
      getStreakSummary(),
      // "Yarın seni N kelime bekliyor" counts words, like Bugün: the daily study's cards only.
      getNextDue(Date.now(), STUDY_MODE_CARD_TYPES.word),
      getSettings(),
    ]);
    return { today, streak: streak.currentStreak, next, timezone: cfgOf(settings).timezone };
  } catch (e) {
    void logError(e, 'summary.day');
    return null;
  }
}

/** How many extra new words "5 yeni kelime daha" can bring (0: none waiting, or paused). */
async function loadExtraNew(): Promise<number> {
  try {
    const more = await getMoreStudyOverview();
    return extraNewMode(more) === 'word' ? (extraNewSteps(more.newWaitingByMode.word)[0] ?? 0) : 0;
  } catch (e) {
    void logError(e, 'summary.extraNew');
    return 0;
  }
}

export function SessionSummary({
  answers,
  start,
  settled,
  canUndo,
  onUndo,
  learnedToday = 0,
  studyMode,
  extra = false,
  notice,
}: SessionSummaryProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useNow();

  // The headline is about the day, so it waits (a moment) until every answer is stored.
  const [stored, setStored] = useState(false);
  useEffect(() => {
    let live = true;
    const done = () => live && setStored(true);
    settled().then(done, done);
    return () => {
      live = false;
    };
  }, [settled]);
  // Learning steps that come back while this screen is open turn into "Devam et" by themselves.
  const [wake, setWake] = useState<readonly (number | null)[]>([]);
  const tick = useStudyTick(wake);
  const day = useLiveQuery(
    async () => (stored ? await loadDay() : undefined),
    [stored, tick],
  );
  const today = day?.today ?? null;
  const nextWake = today
    ? [
        today.nextLearningDue === null ? null : today.nextLearningDue - DEFAULT_LEARN_AHEAD_MS,
        today.dayEnd,
      ]
    : [];
  if (nextWake.join(',') !== wake.join(',')) setWake(nextWake);

  const allDone = today?.left === 0;
  const extraNew = useLiveQuery(
    async () => (allDone ? await loadExtraNew() : undefined),
    [allDone],
  );
  const [opening, setOpening] = useState(false);
  const studyMore = async (count: number) => {
    setOpening(true);
    try {
      await addExtraNew(count, 'word');
      await navigate('/study?mode=word');
    } catch (e) {
      void logError(e, 'summary.addExtraNew');
      toast({ title: t('more.addFailed'), tone: 'danger' });
      setOpening(false);
    }
  };

  const ready = day !== undefined;
  const recall = sessionRecall(
    answers.map((a) => ({ noteId: a.view.note.id, rating: a.rating })),
  );
  const round = extra || (studyMode !== undefined && studyMode !== 'word');
  const end = sessionEnd({ extra: round, leftToday: today?.left ?? null });
  const nextMode = today?.nextReady ?? null;
  const known = recall.remembered;
  const recallText =
    known === 0
      ? t('review.summary.studied', { count: recall.words })
      : known === recall.words
        ? t('review.summary.recalledAll', { count: recall.words })
        : t('review.summary.recalled', {
            count: recall.words,
            known,
            suffix: possessiveAccusativeSuffix(known),
          });
  const comingText =
    !day || !today
      ? null
      : nextMode
        ? t('review.summary.left', { count: today.left })
        : today.later > 0
          ? t('review.summary.waiting', {
              count: today.later,
              time: durationText(t, Math.max(60_000, (today.nextLearningDue ?? now) - now)),
            })
          : day.next.kind === 'tomorrow'
            ? t('review.summary.tomorrow', { count: day.next.count })
            : day.next.kind === 'date'
              ? nextDueText(t, day.next, now, day.timezone)
              : null;
  const movedUp = stageChanges(answers).length;
  // What else this session changed, in one quiet line; nothing when nothing did.
  const quiet = [
    start && !start.todayActive && day && day.streak > 0
      ? t('review.summary.streak', { count: day.streak })
      : null,
    learnedToday > 0
      ? t('review.summary.learned', { count: learnedToday })
      : movedUp > 0
        ? t('review.summary.movedUp', { count: movedUp })
        : null,
  ].filter(Boolean);
  const hard = recall.missed.slice(0, MAX_HARD_WORDS).map((id) => {
    const { note, sense, senses } = answers.find((a) => a.view.note.id === id)!.view;
    const shown = sense ?? senses[0];
    return { id, term: note.term, meaning: shown ? meaningOf(shown) : '' };
  });

  return (
    <EndScreen
      testId="session-summary"
      ready={ready}
      title={t(`review.summary.${end}`)}
      notice={notice}
      top={
        canUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="-mr-3 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-ui text-hero-muted transition-colors duration-(--duration-micro) hover:bg-hero-raised hover:text-hero-fg focus-visible:outline-hero-action"
          >
            <Icon name="undo" size={20} />
            {t('review.undoLast')}
          </button>
        )
      }
      lines={
        <>
          <p data-testid="summary-words">{recallText}</p>
          {comingText && <p data-testid="summary-next-due">{comingText}</p>}
        </>
      }
      quiet={quiet.join(' · ')}
      hardTitle={t('review.summary.hard')}
      hard={hard}
    >
      {nextMode ? (
        <>
          <Link
            to={`/study?mode=${nextMode}`}
            data-testid="summary-next"
            className={endPrimaryButton}
          >
            {t('review.summary.continueMode')}
          </Link>
          <Link to="/" className={endTextButton}>
            {t('review.summary.finish')}
          </Link>
        </>
      ) : (
        <>
          <Link to="/" className={endPrimaryButton}>
            {t('review.summary.finish')}
          </Link>
          {!!extraNew && (
            <button
              type="button"
              data-testid="summary-more-new"
              disabled={opening}
              aria-busy={opening || undefined}
              onClick={() => void studyMore(extraNew)}
              className={endTextButton}
            >
              {opening && <Spinner size={16} />}
              {t('review.summary.moreNew', { count: extraNew })}
            </button>
          )}
          {/* Keeps the place while the answer is on its way, so "Bitir" does not jump. */}
          {allDone && extraNew === undefined && <span aria-hidden="true" className="h-13" />}
        </>
      )}
    </EndScreen>
  );
}
