// "Haftalık rapor" tab of the stats screen (v0.3 İP7). The numbers are the device's
// (domain/weeklyReport.ts); the comment is ai-report's, shown only as text under them; the
// suggestion is one fixed focus with one button.
import { useLiveQuery } from 'dexie-react-hooks';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  db,
  getSettings,
  listWeeklyReports,
  logError,
  markReportSeen,
  type ReportListItem,
  updateSettings,
} from '@/data';
import type { ReportGroupStat, WeeklyReportSummary } from '@/domain/types';
import { shownRetention } from '@/domain/weeklyReport';
import { newLimitAction } from '@/domain/progressView';
import { useAuth } from '@/features/auth/session';
import { practiceHref } from '@/features/extra/links';
import { formatDayMonth, formatNumber, formatPercent } from '@/features/stats/format';
import { groupLabel } from '@/features/stats/groupLabel';
import { KeySection, QuietDetails } from '@/features/stats/KeySection';
import { Button, buttonClasses, cn, EmptyState, Skeleton, toast } from '@/ui';
import { kickReports } from './queue';

/**
 * `onOpen` runs once when the tab opens (default: the report runner, so this week's report and
 * a missing comment are made now instead of at the next hourly run).
 */
export function ReportPanel({ onOpen = kickReports }: { onOpen?: () => void }) {
  const { t } = useTranslation();
  useEffect(() => onOpen(), [onOpen]);
  const view = useLiveQuery(async () => {
    const [reports, sources] = await Promise.all([listWeeklyReports(), db.sources.toArray()]);
    return { reports, sourceTitles: Object.fromEntries(sources.map((s) => [s.id, s.title])) };
  }, []);
  const latest = view?.reports[0];
  const latestWeek = latest?.week;

  // Opening the tab is seeing the report: the home note goes away.
  useEffect(() => {
    if (latestWeek)
      void markReportSeen(latestWeek).catch((e: unknown) => void logError(e, 'report.seen'));
  }, [latestWeek]);

  if (!view) {
    return (
      <div aria-busy="true" className="px-2">
        <span className="sr-only">{t('report.loading')}</span>
        <Skeleton lines={5} />
      </div>
    );
  }
  if (!latest) {
    return (
      <EmptyState
        title={t('report.emptyTitle')}
        description={t('report.empty')}
        action={
          <Link to="/study" className={buttonClasses()}>
            {t('stats.unlock.start')}
          </Link>
        }
      />
    );
  }
  return (
    <div className="flex max-w-(--page-reading) flex-col gap-14">
      <ReportCard report={latest} sourceTitles={view.sourceTitles} />
      <PastReports reports={view.reports.slice(1)} />
    </div>
  );
}

function weekRange(s: Pick<WeeklyReportSummary, 'week' | 'week_end'>, t: TFunction): string {
  return t('report.weekRange', { from: formatDayMonth(s.week), to: formatDayMonth(s.week_end) });
}

function groupText(t: TFunction, g: ReportGroupStat, sourceTitles: Record<string, string>): string {
  return t('report.groupName', {
    name: groupLabel(t, g, sourceTitles),
    dimension: t(`progress.groups.dimensions.${g.dimension}`).toLocaleLowerCase('tr'),
  });
}

function ReportCard({
  report,
  sourceTitles,
}: {
  report: ReportListItem;
  sourceTitles: Record<string, string>;
}) {
  const { t } = useTranslation();
  // A guest's comment never comes by itself: it needs the account, not a connection (B9).
  const signedIn = useAuth().status === 'signed_in';
  const s = report.summary;
  const retention = shownRetention(s.retention);
  const numbers = [
    { key: 'reviews', label: t('report.reviews'), value: formatNumber(s.reviews) },
    {
      key: 'minutes',
      label: t('report.minutes'),
      value: t('report.minutesValue', { count: s.minutes }),
    },
    { key: 'learned', label: t('report.newLearned'), value: formatNumber(s.new_learned) },
    {
      key: 'retention',
      label: t('report.retention'),
      value: retention === null ? t('report.retentionFew') : formatPercent(retention),
      muted: retention === null,
    },
    {
      key: 'streak',
      label: t('report.streak'),
      value: t('report.streakValue', { count: s.streak }),
    },
  ];
  return (
    <KeySection
      id="report-title"
      testId="weekly-report"
      title={t('report.title')}
      value={t('report.activeDaysValue', { count: s.active_days })}
      unit={t('report.activeDays')}
      note={weekRange(s, t)}
    >
      <dl aria-label={t('report.numbersLabel')} className="divide-y divide-border">
        {numbers.map((n) => (
          <div key={n.key} className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-ui text-fg-muted">{n.label}</dt>
            <dd
              className={cn(
                'tabular shrink-0 text-ui',
                n.muted ? 'text-fg-muted' : 'font-semibold text-fg',
              )}
            >
              {n.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1.5 text-ui text-fg">
        {s.strongest ? (
          <p>
            {t('report.strongest', {
              group: groupText(t, s.strongest, sourceTitles),
              rate: formatPercent(s.strongest.passed / s.strongest.n),
            })}
          </p>
        ) : null}
        {s.weakest ? (
          <p>
            {t('report.weakest', {
              group: groupText(t, s.weakest, sourceTitles),
              rate: formatPercent(s.weakest.passed / s.weakest.n),
            })}
          </p>
        ) : (
          <p className="text-fg-muted">{t('report.noGroups')}</p>
        )}
        {s.weakest && s.groups_days === 28 ? (
          <p className="text-caption text-fg-muted">{t('report.groups28')}</p>
        ) : null}
      </div>

      {s.goals.length > 0 ? (
        <div>
          <h3 className="text-body font-semibold text-fg">{t('report.goalsTitle')}</h3>
          <ul className="mt-1 flex flex-col gap-1 text-ui">
            {s.goals.map((g) => (
              <li key={g.key} className="tabular">
                {t('report.goalLine', {
                  label: t(`goals.${g.key}`),
                  value: formatNumber(g.value),
                  target: formatNumber(g.target),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <h3 className="text-body font-semibold text-fg">{t('report.commentTitle')}</h3>
        {report.comment ? (
          <>
            <p className="mt-1 text-ui text-fg" data-testid="report-comment">
              {report.comment}
            </p>
            <p className="mt-2 text-caption text-fg-muted">{t('report.commentNote')}</p>
          </>
        ) : (
          <p className="mt-1 text-ui text-fg-muted" data-testid="report-comment-missing">
            {report.pending
              ? t(signedIn ? 'report.commentPending' : 'report.commentGuest')
              : t('report.commentNone')}
          </p>
        )}
      </div>

      <FocusBlock summary={s} />

      <QuietDetails label={t('progress.howTitle')}>
        <p>{t('report.retentionHint')}</p>
      </QuietDetails>
    </KeySection>
  );
}

const PRACTICE_FOCUS = new Set(['practice_weakest', 'practice_gap']);
const KNOWN_FOCUS = new Set([
  'lower_new_limit',
  'come_back',
  'practice_weakest',
  'practice_gap',
  'mnemonic_hard',
  'add_words',
  'keep_going',
]);

/** The focus of the week and its one button. An unknown key (a newer app) reads as keep_going. */
function FocusBlock({ summary: s }: { summary: WeeklyReportSummary }) {
  const { t } = useTranslation();
  const limit = useLiveQuery(async () => (await getSettings()).daily_new_limit, []);
  const [busy, setBusy] = useState(false);
  let focus = KNOWN_FOCUS.has(s.focus) ? s.focus : 'keep_going';
  const ids = s.focus_note_ids;
  if ((PRACTICE_FOCUS.has(focus) || focus === 'mnemonic_hard') && ids.length === 0)
    focus = 'keep_going';
  if (focus === 'lower_new_limit' && s.focus_value === null) focus = 'keep_going';
  const value = s.focus_value ?? 0;

  const actionClass = buttonClasses({ wrap: true });
  let action: React.ReactNode;
  const limitAction = focus === 'lower_new_limit' ? newLimitAction(limit, value) : null;
  if (focus === 'lower_new_limit') {
    // "Sınırı N yap" only when it really lowers the limit (v0.5.1): a limit the user already
    // lowered further must not be raised back by this button.
    action =
      limitAction === null ? null : limitAction === 'done' ? (
        <p className="text-meta text-fg-muted">{t('report.action.lower_new_limitDone', { value })}</p>
      ) : limitAction === 'already' ? (
        <p className="text-meta text-fg-muted">
          {t('report.action.lower_new_limitAlready', { limit })}
        </p>
      ) : (
        <Button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            updateSettings({ daily_new_limit: value })
              .then(() =>
                toast({
                  title: t('report.action.lower_new_limitDone', { value }),
                  tone: 'success',
                }),
              )
              .catch((e: unknown) => void logError(e, 'report.limit'))
              .finally(() => setBusy(false));
          }}
        >
          {t('report.action.lower_new_limit', { value })}
        </Button>
      );
  } else if (PRACTICE_FOCUS.has(focus)) {
    action = (
      <Link
        to={practiceHref({
          source: 'list',
          size: ids.length > 10 ? 20 : 10,
          tag: null,
          notes: ids,
        })}
        className={actionClass}
      >
        {t(`report.action.${focus as 'practice_gap'}`, { count: ids.length })}
      </Link>
    );
  } else {
    const to =
      focus === 'mnemonic_hard'
        ? `/decks?note=${encodeURIComponent(ids[0]!)}`
        : focus === 'add_words'
          ? '/add'
          : '/study?mode=word';
    action = (
      <Link to={to} className={actionClass}>
        {t(`report.action.${focus as 'come_back'}`)}
      </Link>
    );
  }
  return (
    <div
      className="flex flex-col items-start gap-2 rounded-card bg-surface p-6"
      data-testid="report-focus"
    >
      <h3 className="text-body font-semibold text-fg">{t('report.focusTitle')}</h3>
      <p className="mb-3 text-ui text-fg-muted">
        {t(`report.focus.${focus as 'come_back'}`, { value })}
      </p>
      {action}
    </div>
  );
}

/** "3 gün · 90 tekrar · 4 yeni kelime · %91": a part that is zero is left out. */
function pastLine(t: TFunction, { summary }: ReportListItem): string {
  const { active_days: days, reviews, new_learned: learned } = summary;
  const retention = shownRetention(summary.retention);
  return [
    t('report.pastDays', { count: days }),
    reviews > 0 ? t('report.pastReviews', { count: reviews, formatted: formatNumber(reviews) }) : null,
    learned > 0 ? t('report.pastLearned', { count: learned }) : null,
    retention !== null ? formatPercent(retention) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function PastReports({ reports }: { reports: ReportListItem[] }) {
  const { t } = useTranslation();
  if (reports.length === 0) return null;
  return (
    <section aria-labelledby="past-reports-title" className="flex flex-col gap-2 px-2">
      <h2 id="past-reports-title" className="text-body font-semibold text-fg">
        {t('report.pastTitle')}
      </h2>
        <ul className="flex flex-col divide-y divide-border">
          {reports.map((r) => (
            <li key={r.week}>
              <details className="group py-3">
                <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-control text-ui">
                  <span className="font-medium text-fg">{weekRange(r.summary, t)}</span>
                  <span className="tabular text-meta text-fg-muted">
                    {pastLine(t, r)}
                  </span>
                </summary>
                {r.comment ? <p className="mt-2 text-meta text-fg">{r.comment}</p> : null}
              </details>
            </li>
          ))}
        </ul>
    </section>
  );
}
