// Bugün (ADR 0092): one thing to do. The date, the Today block with the day's word study
// (ADR 0079: Kelime çalışma only), then a few quiet lines: at most one note, the text to read,
// last week's report until it is opened, the other ways to study, the streak and the day's goal.
// "Biraz daha çalış" once the day is done, "Beklerken" while only learning steps wait. Word
// counts, goals and the word bank live in İlerleme and Kelimeler. One column on every width.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { logError, setMeta } from '@/data';
import { openAddSheet } from '@/features/add/addSheetStore';
import { FsrsOptOffer } from '@/features/fsrs/FsrsOptOffer';
import { LevelChangeLine, LevelTestOffer } from '@/features/leveltest/LevelHomeNotes';
import { LoadNotes } from '@/features/load/LoadNotes';
import { FirstRunGate } from '@/features/onboarding/FirstRunGate';
import { useOnboardingAdding } from '@/features/onboarding/state';
import { InterestsPrompt } from '@/features/profile/InterestsPrompt';
import { TodayReading } from '@/features/reader/TodayReadingCard';
import { REPORT_TAB_PARAM } from '@/features/report/links';
import { StreakFreezeNote } from '@/features/smart/StreakFreezeNote';
import { useNow } from '@/features/settings/useNow';
import { formatNumber } from '@/features/stats/format';
import { READY_DECKS_HREF } from '@/features/decks/deckUi';
import { useTodayStudy } from '@/features/review/studyModes';
import { useStudyTick } from '@/features/review/studyClock';
import {
  Button,
  buttonClasses,
  Card,
  ListGroup,
  ListRow,
  ProfileButton,
  SectionHeader,
} from '@/ui';
import { GoalPrompt } from './GoalPrompt';
import { WhileWaiting } from './WhileWaiting';
import { ReminderOffer } from '@/features/notify/ReminderOffer';
import { BackupReminder } from '@/features/settings/BackupReminder';
import { homeDate } from './greeting';
import { HomeNote } from './HomeNote';
import { hasMoreStudy } from '@/features/extra/links';
import { MoreStudy } from './MoreStudy';
import { getHomeCore, type HomeCore } from './queries';
import { PlaceRow } from './PlaceRow';
import { type HeroData, StreakLine, TodayHero } from './TodayHero';
import {
  getHomeDecks,
  getHomeGoals,
  getMoreOverview,
  getReportShortcut,
  getTodayActivity,
  HOME_FREQ_SIZE,
  type HomeDeck,
  STAGE_RULE_NOTE_KEY,
  stageRuleNoteVisible,
} from './todayQueries';
import { useSettled } from './settle';

const GOALS_EDIT_HREF = '/progress?edit=goals';

export function HomeScreen() {
  // Time-dependent (streak day, "what comes next"): recomputed at the day change and on resume.
  const tick = useStudyTick();
  const core = useLiveQuery(() => getHomeCore(), [tick]);
  // The deck step stays up while its deck goes in (v0.5.3 A1): no flash of the empty home.
  const addingDeck = useOnboardingAdding();
  // A brand-new user gets the guided first run (features/onboarding, v0.5.1).
  if (addingDeck || (core && !core.hasCards))
    return (
      <FirstRunGate>
        <HomeWelcome />
      </FirstRunGate>
    );
  return (
    <HomeFrame timezone={core?.timezone} dayStartHour={core?.dayStartHour}>
      {core ? <Dashboard core={core} /> : <TodaySkeleton />}
    </HomeFrame>
  );
}

/** The date, the way to Profil, and one narrow column: Bugün is a single thing to do. */
function HomeFrame({
  timezone,
  dayStartHour,
  title,
  children,
}: {
  timezone: string | undefined;
  dayStartHour?: number;
  /** A visible page title (the welcome screen); Bugün's own h1 is in the Today block. */
  title?: string;
  children: React.ReactNode;
}) {
  const at = useNow();
  return (
    <div className="mx-auto w-full max-w-(--page-reading) px-4 pt-6 pb-10 sm:px-6 md:pt-10">
      <header className="mb-4 flex min-h-11 items-center justify-between gap-3 pl-2">
        <p className="text-body text-fg-muted">{homeDate(at, timezone, dayStartHour)}</p>
        <ProfileButton />
      </header>
      {title && (
        <h1 className="mb-6 px-2 font-serif text-page text-accent-text">{title}</h1>
      )}
      {children}
    </div>
  );
}

function Dashboard({ core }: { core: HomeCore }) {
  const { t } = useTranslation();
  const study = useTodayStudy();
  const tick = useStudyTick();
  const activity = useLiveQuery(() => getTodayActivity(), [tick]);
  // The heavy, secondary reads (whole-history goals, extra-study queues, the weekly report and
  // the notes below the card) start once the Today card has painted and the page is idle for a
  // moment (decisions 0053, 0059), so a tap on "Çalışmaya başla" right away opens the session.
  const heroReady = useSettled(study !== undefined && activity !== undefined);
  const goals = useLiveQuery(() => (heroReady ? getHomeGoals() : undefined), [heroReady]);
  const moreResult = useLiveQuery(
    () => (heroReady ? getMoreOverview() : undefined),
    [heroReady, tick],
  );
  const more = moreResult?.ok ? moreResult.more : null;
  const moreError = moreResult && !moreResult.ok ? moreResult.error : null;
  useEffect(() => {
    if (moreError) void logError(moreError, 'home.moreStudy');
  }, [moreError]);
  const report = useLiveQuery(() => (heroReady ? getReportShortcut() : undefined), [heroReady]);

  if (!study || !activity) return <TodaySkeleton />;
  // "Biraz daha çalış" once the daily word study is done, the learning steps that come back
  // later today included (v0.5.2, review B1; ADR 0079: the other modes are extra practice).
  const allDone = study.left === 0;
  // v0.5.3 A6: only learning steps wait (nothing ready now, some later today).
  const waiting = study.ready === 0 && study.later > 0;
  const moreBelow = allDone && !!more && hasMoreStudy(more);
  const data: HeroData = {
    study,
    activity,
    streak: core.streak,
    next: allDone ? core.next : null,
    now: core.now,
    timezone: core.timezone,
  };

  return (
    <div className="flex flex-col gap-3">
      <TodayHero moreBelow={moreBelow} data={data} />
      {heroReady && (
        <>
          <Notes sessionOver={study.ready === 0} goalPrompt={goals?.dayTarget === null} />
          <TodayReading />
          {report && (
            <PlaceRow
              to={`/progress?tab=${REPORT_TAB_PARAM}`}
              title={t('today.reportTitle')}
              body={
                report.activeDays > 0
                  ? t('today.reportBody', { count: report.activeDays, fresh: report.newCards })
                  : t('today.reportBodyEmpty')
              }
              testId="home-report"
            />
          )}
          {study.extraModes.length > 0 && !waiting && (
            <PlaceRow
              to="/study"
              title={t('today.otherStudy')}
              body={t('today.otherStudyBody')}
              testId="extra-study"
            />
          )}
        </>
      )}
      <div className="pt-3">
        <StreakLine data={data} />
        {goals && goals.dayTarget !== null && (
          <Link
            to={GOALS_EDIT_HREF}
            data-testid="goal-day"
            className="flex min-h-11 w-fit items-center rounded-full px-2 text-ui text-fg-muted hover:text-fg"
          >
            {activity.minutes >= goals.dayTarget
              ? t('today.goalTodayDone')
              : t('today.goalLine', { value: activity.minutes, target: goals.dayTarget })}
          </Link>
        )}
      </div>
      {allDone && more && (
        <div className="pt-4">
          <MoreStudy more={more} />
        </div>
      )}
      {waiting && moreResult !== undefined && (
        <div className="pt-4">
          <WhileWaiting
            more={more}
            nextDue={study.nextLearningDue}
            minutes={
              study.nextLearningDue === null
                ? null
                : Math.max(1, Math.ceil((study.nextLearningDue - core.now) / 60_000))
            }
          />
        </div>
      )}
    </div>
  );
}

/** Decks for the user, read once per visit (the word bank is large and rarely changes). */
function useHomeDecks(enabled: boolean): HomeDeck[] | undefined {
  const [decks, setDecks] = useState<HomeDeck[]>();
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getHomeDecks()
      .then((d) => live && setDecks(d))
      .catch((e: unknown) => void logError(e, 'home.decks'));
    return () => {
      live = false;
    };
  }, [enabled]);
  return decks;
}

/**
 * Bugün's one note slot (v0.5.1; v0.5.3 A7, ADR 0072): every prompt card of the page goes
 * here, most important first, and only the first one that renders is shown; the next comes up
 * once it is closed or answered. Every note stays mounted and decides by itself whether it
 * renders. The reminder offer (A4), the guest backup reminder (weekly, once above the hero)
 * and the daily-goal prompt joined the queue in v0.5.3.
 */
function Notes({ sessionOver, goalPrompt }: { sessionOver: boolean; goalPrompt: boolean }) {
  return (
    <div
      className="flex flex-col empty:hidden [&>:empty]:hidden [&>:not(:empty)~*]:hidden"
      data-testid="home-notes"
    >
      <StageRuleNote />
      <StreakFreezeNote />
      <LoadNotes />
      <ReminderOffer sessionOver={sessionOver} />
      <BackupReminder />
      <FsrsOptOffer />
      <InterestsPrompt />
      <LevelChangeLine />
      {goalPrompt && <GoalPrompt />}
    </div>
  );
}

/** Shown once after the update (docs/plan "Öğrenme modeli" 6), until closed. */
function StageRuleNote() {
  const { t } = useTranslation();
  const visible = useLiveQuery(() => stageRuleNoteVisible(), []);
  if (!visible) return null;
  return (
    <HomeNote
      titleId="stage-rule-title"
      icon="info"
      title={t('today.ruleTitle')}
      data-testid="stage-rule-note"
      onClose={() =>
        void setMeta(STAGE_RULE_NOTE_KEY, true).catch(
          (e: unknown) => void logError(e, 'home.ruleNote'),
        )
      }
    >
      <p>{t('today.ruleBody')}</p>
    </HomeNote>
  );
}

/** The Today block before its numbers are in. */
function TodaySkeleton() {
  return (
    <div
      aria-busy="true"
      className="min-h-[min(24rem,52dvh)] animate-shimmer rounded-4xl bg-surface motion-reduce:animate-none"
    />
  );
}

/** "Senin için desteler": ready-made decks that suit a new user (Kelimeler → Hazır desteler has them all). */
function DecksForYou({ decks }: { decks: HomeDeck[] }) {
  const { t } = useTranslation();
  if (decks.length === 0) return null;
  return (
    <section aria-labelledby="decks-for-you-title">
      <SectionHeader
        id="decks-for-you-title"
        title={t('today.decksTitle')}
        action={
          <Link to={READY_DECKS_HREF} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
            {t('today.decksDiscover')}
          </Link>
        }
      />
      <ListGroup>
        {decks.map((d) => (
          <ListRow
            key={d.key}
            to={`/decks/suggested/${d.key}`}
            leadingIcon="layers"
            leadingTone="accent"
            title={
              d.kind === 'freq'
                ? t('today.deckFreq', { count: HOME_FREQ_SIZE })
                : t('today.deckLevelVerbs', { level: d.level })
            }
            description={
              d.have !== null && d.size !== null
                ? t('today.deckHave', { have: formatNumber(d.have), size: formatNumber(d.size) })
                : t('today.deckReady')
            }
          />
        ))}
      </ListGroup>
    </section>
  );
}

/** No words yet: three steps, the Add sheet, the level test and decks to start from. */
function HomeWelcome() {
  const { t } = useTranslation();
  const decks = useHomeDecks(true);
  // A first-time user learns the counting rule as it is: the "rule changed" note is not for them.
  useEffect(() => {
    void setMeta(STAGE_RULE_NOTE_KEY, true).catch(
      (e: unknown) => void logError(e, 'home.ruleNote'),
    );
  }, []);
  const steps = [t('home.emptyStep1'), t('home.emptyStep2'), t('home.emptyStep3')];
  return (
    <HomeFrame timezone={undefined} title={t('home.emptyTitle')}>
      <div className="flex flex-col gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          <Card padding="lg" className="flex flex-col gap-6">
            <p className="text-lead text-fg-muted">{t('home.emptyBody')}</p>
            <ol className="flex flex-col gap-4">
              {steps.map((s, i) => (
                <li key={s} className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className="tabular flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-ui font-semibold text-accent-text"
                  >
                    {i + 1}
                  </span>
                  <p className="pt-1 text-ui text-fg">{s}</p>
                </li>
              ))}
            </ol>
            <Button
              size="lg"
              fullWidth
              leadingIcon="plus"
              onClick={openAddSheet}
              aria-haspopup="dialog"
            >
              {t('home.emptyAction')}
            </Button>
          </Card>
          <LevelTestOffer />
        </div>
        <div className="flex min-w-0 flex-col gap-8">{decks && <DecksForYou decks={decks} />}</div>
      </div>
    </HomeFrame>
  );
}
