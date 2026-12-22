// /progress, "İlerleme" (v0.5.2 design 4.15). Three tabs:
//   Genel          words by stage, level + level path, continuity (streak,
//                  heatmap), goals, the next 30 days, struggling words, recall, weekly report link
//   Gelişim        (?tab=gelisim) recognition–production gap, retention by group, 12-week series,
//                  and the full struggling-words list
//   Haftalık rapor (?tab=rapor)
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { db, getHardPracticeCount, getHeatmap, getStreakSummary } from '@/data';
import {
  activityBasics,
  isProgressBeginner,
  progressUnlocks,
  type UnlockInfo,
} from '@/domain/progressView';
import type { HeatmapCell, StreakSummary } from '@/domain/streak';
import { practiceHref } from '@/features/extra/links';
import { LeechStatsSection } from '@/features/leech';
import { LevelTile } from '@/features/leveltest/LevelTile';
import { WorkloadSection } from '@/features/load/WorkloadChart';
import { GoalsSection } from '@/features/report/GoalsSection';
import { REPORT_TAB_PARAM } from '@/features/report/links';
import { ReportPanel } from '@/features/report/ReportPanel';
import { buttonClasses, ListGroup, ListRow, PageFrame, Skeleton, Tabs } from '@/ui';
import { formatDuration, formatNumber, formatPercent } from './format';
import { Heatmap } from './Heatmap';
import { KeySection } from './KeySection';
import { ProgressPanel } from './ProgressPanel';
import { StagesSection } from './StagesSection';

export const PROGRESS_TAB_PARAM = 'gelisim';
export { REPORT_TAB_PARAM };
const TAB_BY_PARAM: Record<string, 'progress' | 'report'> = {
  [PROGRESS_TAB_PARAM]: 'progress',
  [REPORT_TAB_PARAM]: 'report',
};

/** Sections straight on the page: one column on phones, two on wide screens. */
const SECTIONS =
  'mt-6 grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-2 lg:items-start';

export function ProgressPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const tab = TAB_BY_PARAM[search.get('tab') ?? ''] ?? 'general';
  const setTab = (v: string) =>
    setSearch(
      v === 'progress'
        ? { tab: PROGRESS_TAB_PARAM }
        : v === 'report'
          ? { tab: REPORT_TAB_PARAM }
          : {},
      { replace: true },
    );

  return (
    <PageFrame
      width="wide"
      title={t('stats.overview.title')}
      back={{ to: '/profile', label: t('settings.index.back') }}
    >
      <Tabs
        label={t('stats.overview.tabsLabel')}
        value={tab}
        onValueChange={setTab}
        items={[
          {
            value: 'general',
            label: t('stats.overview.tabGeneral'),
            content: <General onReport={() => setTab('report')} />,
          },
          {
            value: 'progress',
            label: t('stats.tabProgress'),
            content: (
              <div className="mt-6 flex flex-col gap-14">
                <ProgressPanel />
                <LeechStatsSection />
              </div>
            ),
          },
          { value: 'report', label: t('stats.tabReport'), content: <ReportPanel /> },
        ]}
      />
    </PageFrame>
  );
}

function General({ onReport }: { onReport: () => void }) {
  const { t } = useTranslation();
  const [search] = useSearchParams();
  const editGoals = search.get('edit') === 'goals';
  const data = useLiveQuery(async () => {
    const [weeks, streak, hard, activity, reports] = await Promise.all([
      getHeatmap(),
      getStreakSummary(),
      getHardPracticeCount(Date.now()),
      db.daily_activity.toArray(),
      // A report waiting for its comment is shown on the report tab too (B7).
      Promise.all([db.weekly_reports.count(), db.report_drafts.count()]).then(([a, b]) => a + b),
    ]);
    return { weeks, streak, hard, basics: activityBasics(activity, streak.today), reports };
  }, []);

  if (!data) {
    return (
      <div className="mt-6 px-2" aria-busy="true">
        <Skeleton lines={4} />
      </div>
    );
  }

  const unlocks = progressUnlocks({
    totalAnswers: data.basics.totalAnswers,
    last30Answers: data.basics.last30Answers,
    // The Gelişim tab counts each direction itself; here only "when" is said.
    recognitionAnswers: 0,
    productionAnswers: 0,
    hasReport: data.reports > 0,
  });

  // Progressive İlerleme (v0.5.1): a new user sees one invitation and the calendar, not a wall of 0s.
  if (isProgressBeginner(data.basics.totalAnswers)) {
    return (
      <div className={SECTIONS}>
        <FirstStepsCard unlocks={unlocks} />
        <Continuity weeks={data.weeks} streak={data.streak} />
        {/* Goals are set here only; a link with ?edit=goals must work on day one too. */}
        {editGoals && <GoalsSection />}
      </div>
    );
  }

  const recall = unlocks.find((u) => u.key === 'recall')!;
  return (
    <div className={SECTIONS}>
      <StagesSection />
      <Continuity weeks={data.weeks} streak={data.streak} />
      <WorkloadSection />
      <div className="flex min-w-0 flex-col gap-12">
        <GoalsSection />
        <LevelTile measureRow />
        <ListGroup aria-label={t('stats.overview.practiceLabel')}>
          <HardRow count={data.hard} />
          <ListRow
            title={t('stats.overview.recallTitle')}
            description={
              recall.open && data.streak.retentionRate !== null
                ? t('stats.overview.recallDetail')
                : t('stats.unlock.items.recall.when', { count: Math.max(1, recall.remaining) })
            }
            meta={
              recall.open && data.streak.retentionRate !== null
                ? formatPercent(data.streak.retentionRate)
                : '—'
            }
          />
          {data.reports > 0 && (
            <ListRow
              onClick={onReport}
              title={t('stats.overview.reportLink')}
              description={t('stats.overview.reportHint')}
            />
          )}
        </ListGroup>
        {data.reports === 0 && (
          <p className="-mt-8 px-2 text-meta text-fg-muted" data-testid="report-locked">
            {t('stats.unlock.reportLater')}
          </p>
        )}
      </div>
    </div>
  );
}

/** What a new user sees first: start studying, and what opens when. */
function FirstStepsCard({ unlocks }: { unlocks: UnlockInfo[] }) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="first-steps-title"
      className="flex flex-col gap-8"
      data-testid="progress-first-steps"
    >
      <div className="flex flex-col items-start gap-2 px-2">
        <h2 id="first-steps-title" className="text-body font-semibold text-fg">
          {t('stats.unlock.title')}
        </h2>
        <p className="text-body text-fg-muted">{t('stats.unlock.body')}</p>
        <Link to="/study" className={buttonClasses({ className: 'mt-4' })}>
          {t('stats.unlock.start')}
        </Link>
      </div>
      <div className="flex flex-col gap-2 px-2">
        <h3 className="text-body font-semibold text-fg">{t('stats.unlock.listTitle')}</h3>
        <ul className="divide-y divide-border" aria-label={t('stats.unlock.listTitle')}>
          {unlocks.map((u) => (
            <li key={u.key} className="flex flex-col gap-0.5 py-3">
              <span className="text-ui font-medium text-fg">
                {t(`stats.unlock.items.${u.key}.name`)}
              </span>
              <span className="text-meta text-fg-muted">
                {u.open
                  ? t('stats.unlock.open')
                  : t(`stats.unlock.items.${u.key}.when`, { count: u.remaining })}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Continuity({ weeks, streak: s }: { weeks: HeatmapCell[][]; streak: StreakSummary }) {
  const { t } = useTranslation();
  return (
    <KeySection
      id="continuity-title"
      title={t('stats.overview.continuity')}
      value={formatNumber(s.currentStreak)}
      unit={t('stats.overview.streakUnit', { count: s.currentStreak })}
      note={s.todayActive ? t('stats.currentStreakToday') : t('stats.currentStreakPending')}
    >
      <Heatmap weeks={weeks} />
      <dl className="flex flex-col gap-2 text-ui">
        {[
          [t('stats.overview.longest'), t('stats.overview.dayCount', { count: s.longestStreak })],
          [
            t('stats.overview.activeDays'),
            t('stats.overview.dayCount', { count: s.totalActiveDays }),
          ],
          [
            t('stats.last30'),
            t('stats.overview.dayCount', { count: s.last30ActiveDays }),
          ],
          [t('stats.avgTime'), s.avgDailyTimeMs ? formatDuration(s.avgDailyTimeMs) : '—'],
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="tabular shrink-0 font-semibold text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </KeySection>
  );
}

/** "Zorlandıkların": cards the hard-words practice would ask now; a link only when there are any. */
function HardRow({ count }: { count: number }) {
  const { t } = useTranslation();
  const row = {
    title: t('stats.overview.hardTitle'),
    description: count > 0 ? t('stats.overview.hardPractice') : t('stats.overview.hardNone'),
    meta: formatNumber(count),
    testId: 'hard-tile',
  };
  return count > 0 ? (
    <ListRow to={practiceHref({ source: 'hard', size: 10, tag: null })} {...row} />
  ) : (
    <ListRow {...row} />
  );
}
