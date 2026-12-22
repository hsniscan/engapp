// A session with nothing to study now (ADR 0092): the same language as the end screen, on the
// page itself. A serif headline, one line, one wide button; the other ways to study are plain
// rows and the × at the top is the way out. While learning steps wait it says when they come
// back ("9 kelime 10 dk sonra"), never "bitti", and turns into "3 kelime hazır" by itself.
import { useLiveQuery } from 'dexie-react-hooks';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { db, getSettings, getStudyQueues } from '@/data';
import { DEFAULT_LEARN_AHEAD_MS } from '@/domain/queue';
import { STUDY_MODE_CARD_TYPES, type StudyMode } from '@/domain/studyMode';
import type { Id } from '@/domain/types';
import { nextDueText } from '@/features/home/nextDueText';
import { cfgOf, getNextDue } from '@/features/home/queries';
import { Button, buttonClasses, ListGroup, ListRow } from '@/ui';
import { CloseRow } from './CloseRow';
import { ModeRow } from './ModeRow';
import { emptyTitle, modeText, startLabel } from './modeText';
import { useStudyTick } from './studyClock';
import { modeLeft, useTodayStudy } from './studyModes';
import { StudySkeleton } from './StudySkeleton';
import { waitingTitle } from './waitingText';

export interface StudyEmptyProps {
  studyMode?: StudyMode;
  /** Tomorrow's cards. */
  ahead: boolean;
  /** A deck-scoped session (Desteler → "Çalış"). */
  deckId?: Id;
  /** With `deckId`: the session's size and shuffle, so the count is that session's (ADR 0080). */
  deckNew?: number;
  deckSeed?: number;
  deckName: string | null;
  canUndo: boolean;
  onUndo: () => void;
}

export function StudyEmpty({
  studyMode,
  ahead,
  deckId,
  deckNew,
  deckSeed,
  deckName,
  canUndo,
  onUndo,
}: StudyEmptyProps) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const [wakeAt, setWakeAt] = useState<number | null>(null);
  // v0.5.2: when the next learning step falls due while this screen is open (or the app comes
  // back), the screen offers to go on ("Devam et") instead of staying on "9 dk sonra".
  const tick = useStudyTick([wakeAt]);
  const study = useTodayStudy();
  const info = useLiveQuery(async () => {
    const now = Date.now();
    const [next, settings, anyNote, deck] = await Promise.all([
      // A mode's empty screen counts that mode's cards only ("Yarın 3 kelime" in Dikte).
      getNextDue(now, studyMode && !ahead ? STUDY_MODE_CARD_TYPES[studyMode] : undefined),
      getSettings(),
      db.notes.filter((n) => n.deleted_at === null).first(),
      deckId
        ? getStudyQueues({ deckId, deckNew, deckSeed }, now).then((q) => q[studyMode ?? 'word'])
        : null,
    ]);
    return { next, deck, tz: cfgOf(settings).timezone, hasWords: !!anyNote, now };
  }, [studyMode, ahead, deckId, deckNew, deckSeed, tick]);
  const nextAt = info?.deck
    ? info.deck.nextLearningDue
    : info?.next.kind === 'later'
      ? info.next.at
      : null;
  const wake = nextAt === null ? null : nextAt - DEFAULT_LEARN_AHEAD_MS;
  if (wake !== wakeAt) setWakeAt(wake);
  if (!info || !study) return <StudySkeleton />;

  const { counts } = study;
  const modes = studyMode ? [studyMode] : study.modes;
  const resumeCount =
    ahead || !info.hasWords
      ? 0
      : info.deck
        ? info.deck.items.length
        : modes.reduce((n, m) => n + modeLeft(counts[m]), 0);
  const waiting = ahead
    ? 0
    : info.deck
      ? info.deck.learningLater.length
      : modes.reduce((n, m) => n + counts[m].later, 0);
  const waits = waiting > 0 && resumeCount === 0;

  const title = !info.hasWords
    ? t('review.noCardsTitle')
    : waits
      ? waitingTitle(t, waiting, nextAt, info.now)
      : resumeCount > 0
        ? t('study.empty.ready', { count: resumeCount })
        : ahead
          ? t('review.aheadEmptyTitle')
          : deckId
            ? t('study.empty.deck', { name: deckName ?? '' })
            : studyMode
              ? emptyTitle(t, studyMode)
              : t('review.emptyTitle');
  const line = !info.hasWords
    ? t('review.noCardsBody')
    : waits
      ? t('study.empty.waitingHint')
      : resumeCount > 0
        ? null
        : studyMode === 'production'
          ? t('study.empty.productionBody')
          : nextDueText(t, info.next, info.now, info.tz);

  // The one button: add a word, go on, the day's own study while it has words, or more study.
  const primary = !info.hasWords
    ? { to: '/add', label: t('review.addCards'), testId: 'study-add' }
    : resumeCount > 0
      ? {
          // A deck session goes on as it was: its deck, size and shuffle are in the address.
          to: deckId ? `${pathname}${search}` : `/study?mode=${studyMode ?? 'mixed'}`,
          label: t('study.empty.resume'),
          testId: 'study-resume',
        }
      : study.ready > 0
        ? { to: '/study?mode=word', label: startLabel(t, 'word'), testId: 'study-other-word' }
        : { to: '/study/more', label: t('review.moreStudy'), testId: 'study-more' };
  const others =
    info.hasWords && studyMode
      ? study.modes.filter(
          (m) =>
            m !== studyMode && primary.testId !== `study-other-${m}` && modeLeft(counts[m]) > 0,
        )
      : [];
  const moreRow = info.hasWords && primary.testId !== 'study-more';

  return (
    <>
      <CloseRow
        end={
          canUndo && (
            <Button variant="ghost" leadingIcon="undo" className="-mr-3" onClick={onUndo}>
              {t('review.undoLast')}
            </Button>
          )
        }
      />
      <div
        data-testid="study-empty"
        className="mx-auto w-full max-w-(--page-reading) px-4 pt-[min(3.5rem,7dvh)] pb-10 sm:px-6"
      >
        <div className="px-2">
          <p className="mb-2 text-ui text-fg-muted">{sessionName(t, studyMode, ahead)}</p>
          <h1 className="font-serif text-page whitespace-pre-line text-ink wrap-break-word md:text-page-lg">
            {title}
          </h1>
          {line && (
            <p
              role="status"
              className="mt-3 text-lead text-fg-muted"
              data-testid={waits ? 'study-waiting' : undefined}
            >
              {line}
            </p>
          )}
        </div>
        <Link
          to={primary.to}
          data-testid={primary.testId}
          className={buttonClasses({ size: 'lg', fullWidth: true, wrap: true, className: 'mt-8' })}
        >
          {primary.label}
        </Link>
        {(others.length > 0 || moreRow) && (
          <ListGroup plain aria-label={t('today.otherStudy')} className="mt-6">
            {others.map((m) => (
              <ModeRow key={m} mode={m} count={counts[m]} testId={`study-other-${m}`} />
            ))}
            {moreRow && (
              <ListRow
                to="/study/more"
                gutter="page"
                testId="study-more"
                title={t('review.moreStudy')}
              />
            )}
          </ListGroup>
        )}
      </div>
    </>
  );
}

/** What this session is, in one small line above the headline. */
function sessionName(t: TFunction, mode: StudyMode | undefined, ahead: boolean): string {
  if (mode) return modeText(t, mode, 'name');
  return ahead ? t('review.aheadBadge') : t('study.mode.mixed.name');
}
