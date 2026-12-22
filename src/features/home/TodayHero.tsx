// The Today block of Bugün (ADR 0092): the day's word study as the one dark field of the page —
// how many words, about how long, and the one button. Three states (ADR 0062): ready (cards
// now), waiting (learning steps later today) and done. ADR 0079: the day is Kelime çalışma only.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getStreakFreezeView } from '@/data';
import type { StreakSummary } from '@/domain/streak';
import type { TodayStudy } from '@/features/review/studyModes';
import { durationText } from '@/features/review/intervalText';
import { useNow } from '@/features/settings/useNow';
import { formatClock, formatDayLong } from '@/features/stats/format';
import { Card, Dialog, HeatStrip, type HeatLevel } from '@/ui';
import { nextDueText } from './nextDueText';
import type { NextDue } from './queries';
import type { TodayActivity, WeekDot } from './todayQueries';

/** Bugün's primary button: the daily word study (ADR 0079). */
export const WORD_STUDY_HREF = '/study?mode=word';

export interface HeroData {
  study: TodayStudy;
  activity: TodayActivity;
  streak: StreakSummary;
  next: NextDue | null;
  now: number;
  timezone: string;
}

export interface TodayHeroProps {
  data: HeroData;
  /** Done state: the "Biraz daha çalış" section follows right under the card (no button then). */
  moreBelow?: boolean;
}

export function TodayHero({ data, moreBelow = false }: TodayHeroProps) {
  // v0.5.2 (ADR 0062): learning steps due later today keep the day open ("5 kart 10 dk sonra").
  if (data.study.ready > 0) return <ReadyCard data={data} />;
  if (data.study.later > 0) return <WaitingCard data={data} />;
  return <DoneCard data={data} moreBelow={moreBelow} />;
}

/** Answers given today in the daily study (Kelime çalışma, ADR 0079). */
function answeredToday(data: HeroData): number {
  return data.study.dailyModes.reduce((n, m) => n + data.activity.answers[m], 0);
}

/** The night block: one layout for every state, so nothing jumps when the day moves on. */
function TodayFrame({
  testId,
  title,
  meta,
  children,
}: {
  testId: string;
  title: string;
  meta: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="today-hero-title"
      data-testid={testId}
      className="flex min-h-[min(24rem,52dvh)] flex-col gap-4 rounded-4xl bg-hero px-6 pt-8 pb-5 text-hero-fg sm:px-9 sm:pt-10 sm:pb-8"
    >
      <h1
        id="today-hero-title"
        className="font-serif text-[min(3.625rem,14vw)] leading-[1.03] tracking-[-0.025em] whitespace-pre-line"
      >
        {title}
      </h1>
      <div className="flex flex-col gap-3 text-lead text-hero-muted">{meta}</div>
      {children && <div className="mt-auto flex flex-col gap-2 pt-4">{children}</div>}
    </section>
  );
}

/** The one button of the block, light on the night. */
const heroButton =
  'inline-flex h-15 w-full items-center justify-center gap-2 rounded-full bg-hero-action px-7 text-lead font-semibold text-hero-action-fg transition-[filter,transform] duration-(--duration-micro) hover:brightness-95 motion-safe:active:scale-[0.98] focus-visible:outline-hero-action';

/** Cards done of today's cards: a thin line, only once the day has begun. */
function DayProgress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  return (
    <div
      role="progressbar"
      aria-label={t('today.heroCaption')}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={t('today.ringLabel', { done, total })}
      className="h-2 overflow-hidden rounded-full bg-hero-line"
    >
      <span
        className="block h-full rounded-full bg-hero-fg transition-[width] duration-(--duration-medium)"
        style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }}
      />
    </div>
  );
}

function WeekStrip({ week }: { week: WeekDot[] }) {
  const { t } = useTranslation();
  const active = week.filter((d) => d.active).length;
  // A kept day (vacation, streak protection) is the lighter shade: the streak went on.
  const days = week.map((d) => ({
    level: (d.active ? 'completed' : d.kept ? 'active' : 'empty') satisfies HeatLevel as HeatLevel,
    label: `${formatDayLong(d.date)}: ${d.active ? t('today.dayActive') : d.kept ? t('today.dayKept') : t('today.dayIdle')}`,
  }));
  return (
    <HeatStrip
      days={days}
      label={t('today.weekDots', { count: active })}
      className="w-full"
    />
  );
}

function StreakText({ streak, done }: { streak: StreakSummary; done: boolean }) {
  const { t } = useTranslation();
  if (streak.currentStreak === 0) return <span>{t('today.streakStart')}</span>;
  const extra = done
    ? t('today.streakGoesOn')
    : streak.longestStreak > streak.currentStreak
      ? t('today.streakLongest', { count: streak.longestStreak })
      : null;
  // One line: "· en uzun 10" wrapped under the streak at 360 px (2026-11-26 M2); the whole
  // button moves below the week strip instead.
  return (
    <span className="whitespace-nowrap">
      <span className="font-semibold text-fg">
        {t('today.streakDays', { count: streak.currentStreak })}
      </span>
      {extra && <span className="font-normal text-fg-muted"> {extra}</span>}
    </span>
  );
}

/** Under the block: the last seven days as one bar, and the streak (opens a short sheet). */
export function StreakLine({ data }: { data: HeroData }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-1 px-2">
      <WeekStrip week={data.activity.week} />
      <button
        type="button"
        data-testid="today-streak"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="-mx-2 flex min-h-11 w-fit max-w-full items-center rounded-full px-2 text-left text-ui text-fg-muted hover:text-fg"
      >
        <StreakText streak={data.streak} done={data.streak.todayActive} />
        <span className="sr-only">{t('today.streakMore')}</span>
      </button>
      <StreakSheet open={open} onOpenChange={setOpen} streak={data.streak} />
    </div>
  );
}

function StreakSheet({
  open,
  onOpenChange,
  streak,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  streak: StreakSummary;
}) {
  const { t } = useTranslation();
  const view = useLiveQuery(() => (open ? getStreakFreezeView() : undefined), [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('today.streakSheet.title')}
      description={t('today.streakDays', { count: streak.currentStreak })}
    >
      <div className="flex flex-col gap-4 pb-1 text-body" data-testid="streak-sheet">
        <p>{t('today.streakSheet.rule')}</p>
        <p className="text-fg-muted">
          {t('today.streakSheet.longest', {
            count: Math.max(streak.longestStreak, streak.currentStreak),
          })}
        </p>
        {view && (
          <Card tone="sunken" padding="md" inset className="flex flex-col gap-1">
            <p className="text-ui font-semibold">{t('today.streakSheet.protectTitle')}</p>
            <p className="text-ui text-fg-muted" data-testid="streak-protection">
              {t('today.streakSheet.protectLeft', { left: view.left, perMonth: view.perMonth })}
            </p>
            <p className="text-meta text-fg-muted">
              {t('today.streakSheet.protectRule', { perMonth: view.perMonth })}
            </p>
          </Card>
        )}
        <p className="text-meta text-fg-muted">{t('today.streakSheet.practice')}</p>
      </div>
    </Dialog>
  );
}

function ReadyCard({ data }: { data: HeroData }) {
  const { t } = useTranslation();
  const { study } = data;
  const done = study.doneCards;
  const answered = answeredToday(data);
  // The numbers of the block are the button's: the session it opens, not the whole day.
  const { cards, review, learning: steps, fresh, minutes, rest } = study.session;
  // Only what there is: "16 tekrar, 8 yeni".
  const split = [
    review > 0 ? t('today.countReview', { count: review }) : null,
    fresh > 0 ? t('today.countNew', { count: fresh }) : null,
    steps > 0 ? t('today.splitSteps', { count: steps }) : null,
  ].filter(Boolean);
  return (
    <TodayFrame
      testId="today-hero"
      title={t('today.heroTitle', { count: cards })}
      meta={
        <>
          <p data-testid="today-split">
            {split.join(', ')}
            {minutes > 0 && (
              <>
                <br />
                {t('today.aboutMinutesLong', { count: minutes })}
              </>
            )}
          </p>
          {(rest > 0 || study.later > 0) && (
            <p data-testid="today-later" className="text-ui">
              {rest > 0
                ? t('today.restLater', { count: rest + study.later })
                : t('today.stepsLater', { count: study.later })}
            </p>
          )}
          {done > 0 && <DayProgress done={done} total={done + study.left} />}
        </>
      }
    >
      <Link to={WORD_STUDY_HREF} data-testid="start-study" className={heroButton}>
        {answered > 0 ? t('today.continue') : t('today.start')}
      </Link>
    </TodayFrame>
  );
}

/**
 * Nothing to study right now, but learning steps come back later today (v0.5.2, review B1):
 * "5 kelime / 10 dk sonra". Not "Bugünlük tamam", and no "Biraz daha çalış" yet. The numbers
 * refresh by themselves when the steps fall due (studyClock.ts).
 */
function WaitingCard({ data }: { data: HeroData }) {
  const { t } = useTranslation();
  const now = useNow();
  const { study } = data;
  const at = study.nextLearningDue;
  // A number and its unit stay on one line of the large title.
  const time =
    at === null ? '' : durationText(t, Math.max(60_000, at - now)).replaceAll(' ', '\u00a0');
  return (
    <TodayFrame
      testId="today-hero-waiting"
      title={t('today.waitingTitle', { count: study.later, time })}
      meta={
        <>
          <p role="status">
            {at === null
              ? t('today.waitingBodyNoClock')
              : t('today.waitingBody', { clock: formatClock(at, data.timezone) })}
          </p>
          <DayProgress done={study.doneCards} total={study.doneCards + study.later} />
        </>
      }
    />
  );
}

function DoneCard({ data, moreBelow }: { data: HeroData; moreBelow: boolean }) {
  const { t } = useTranslation();
  const { activity } = data;
  const studied = answeredToday(data) > 0;
  const { reviewed, fresh } = activity.word;
  // Only what there is: "2 yeni kart", not "0 tekrar, 2 yeni kart".
  const split = [
    reviewed > 0 ? t('today.countReview', { count: reviewed }) : null,
    fresh > 0 ? t('today.doneNew', { count: fresh }) : null,
  ].filter(Boolean);
  return (
    <TodayFrame
      testId="today-hero-done"
      title={studied ? t('today.doneTitle') : t('today.nothingTitle')}
      meta={
        <>
          <p className="empty:hidden">{studied ? split.join(', ') : t('today.nothingBody')}</p>
          {data.next && <p role="status">{nextDueText(t, data.next, data.now, data.timezone)}</p>}
        </>
      }
    >
      {!moreBelow && studied && (
        <Link to="/study/more" className={heroButton}>
          {t('home.moreStudy')}
        </Link>
      )}
    </TodayFrame>
  );
}
