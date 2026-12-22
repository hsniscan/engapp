// "Gelişim" tab of the stats screen (v0.3 İP5): the recognition–production gap with a
// practice round over the biggest gaps, retention by category and the 12-week series.
// Every number comes from domain/retention.ts via data/progress.ts.
import { useLiveQuery } from 'dexie-react-hooks';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { loadLevelData, levelDataNow, logError } from '@/data';
import { getProgressView, type ProgressView } from '@/data/progress';
import {
  type GroupRetention,
  RETENTION_DIMENSIONS,
  type RetentionDimension,
  type RetentionStat,
} from '@/domain/retention';
import { shouldNudgeGap } from '@/domain/progressView';
import { practiceHref } from '@/features/extra/links';
import { buttonClasses, EmptyState, Select, Skeleton, Tooltip } from '@/ui';
import { formatPercent } from './format';
import { groupLabel, weakestGroupLabel } from './groupLabel';
import { KeySection, QuietDetails } from './KeySection';
import { useWordStages } from './useWordStages';
import { LearnedChart, RetentionBar, RetentionLineChart, SeriesTable } from './ProgressCharts';

export function ProgressPanel() {
  const { t } = useTranslation();
  // Word levels need the client level file; the view is rebuilt once it is loaded.
  const [levelsReady, setLevelsReady] = useState(() => levelDataNow() !== null);
  useEffect(() => {
    if (levelsReady) return;
    let alive = true;
    loadLevelData()
      .then(() => alive && setLevelsReady(true))
      .catch((e: unknown) => void logError(e, 'progress:levels'));
    return () => {
      alive = false;
    };
  }, [levelsReady]);
  const view = useLiveQuery(() => getProgressView(Date.now()), [levelsReady]);

  if (!view) {
    return (
      <div aria-busy="true" className="px-2">
        <span className="sr-only">{t('progress.loading')}</span>
        <Skeleton lines={4} />
      </div>
    );
  }

  const { report } = view;
  const nothing =
    report.overall.n === 0 && report.series.every((p) => p.n === 0 && p.learnedTotal === 0);
  if (nothing) {
    return (
      <EmptyState
        title={t('progress.emptyTitle')}
        description={t('progress.empty')}
        action={
          <Link to="/study" className={buttonClasses()}>
            {t('stats.unlock.start')}
          </Link>
        }
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-2 lg:items-start">
      <GapSection view={view} />
      <GroupsSection view={view} />
      <SeriesSection view={view} />
    </div>
  );
}

function rateText(t: TFunction, s: RetentionStat): string {
  return s.enough && s.rate !== null ? formatPercent(s.rate) : t('progress.fewData');
}

function GapSection({ view }: { view: ProgressView }) {
  const { t } = useTranslation();
  const { gap } = view.report;
  const ids = view.gapNoteIds;
  // No practice nudge when both directions are (as shown) equal or production is ahead.
  const nudge = shouldNudgeGap({
    recognitionRate: gap.gap === null ? null : gap.recognition.rate,
    productionRate: gap.gap === null ? null : gap.production.rate,
    noteCount: ids.length,
  });
  const directions = [
    { key: 'recognition', label: t('progress.gap.recognition'), stat: gap.recognition },
    { key: 'production', label: t('progress.gap.production'), stat: gap.production },
  ] as const;
  const { overall } = view.report;
  return (
    <KeySection
      id="gap-title"
      title={t('progress.gap.title')}
      value={overall.enough && overall.rate !== null ? formatPercent(overall.rate) : undefined}
      unit={t('progress.overallUnit')}
      note={gap.gap === null ? t('progress.gap.sentenceFew') : undefined}
    >
      <ul className="flex flex-col gap-4">
        {directions.map((d) => (
          <li key={d.key} className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="text-ui text-fg">{d.label}</span>
              <span className="tabular text-ui">
                <span className={d.stat.enough ? 'font-semibold text-fg' : 'text-fg-muted'}>
                  {rateText(t, d.stat)}
                </span>
                <span className="text-meta text-fg-muted">
                  {' · '}
                  {t('progress.answers', { count: d.stat.n })}
                </span>
              </span>
            </div>
            <RetentionBar stat={d.stat} />
          </li>
        ))}
      </ul>
      {!nudge && ids.length > 0 ? (
        <p className="text-ui text-fg-muted" data-testid="gap-equal">
          {t('progress.gap.equal')}
        </p>
      ) : nudge ? (
        <div className="flex flex-col items-start gap-4">
          <p className="text-ui text-fg-muted">
            {t('progress.gap.practiceHint')}{' '}
            <span lang="en" className="font-serif text-lead text-ink">
              {view.gapTerms.filter(Boolean).join(', ')}
              {ids.length > view.gapTerms.length ? '…' : ''}
            </span>
          </p>
          <Link
            to={practiceHref({
              source: 'list',
              size: ids.length > 10 ? 20 : 10,
              tag: null,
              notes: ids,
            })}
            className={buttonClasses({ variant: 'secondary', wrap: true })}
          >
            {t('progress.gap.practice', { count: ids.length })}
          </Link>
        </div>
      ) : (
        <p className="text-ui text-fg-muted">{t('progress.gap.noList')}</p>
      )}
      <QuietDetails label={t('progress.howTitle')}>
        <p>{t('progress.rule')}</p>
        <p>{t('progress.groups.overallHint')}</p>
      </QuietDetails>
    </KeySection>
  );
}

function GroupsSection({ view }: { view: ProgressView }) {
  const { t } = useTranslation();
  const { report } = view;
  // Open on the weakest group's list, so the group the line names is in the list below it.
  const [dimension, setDimension] = useState<RetentionDimension>(
    () => report.weakest?.dimension ?? 'term_type',
  );
  const groups = report.groups[dimension];
  const label = (g: GroupRetention) => groupLabel(t, g, view.sourceTitles);
  const dimLabel = t(`progress.groups.dimensions.${dimension}`);
  return (
    <KeySection
      id="groups-title"
      title={t('progress.groups.title')}
      value={report.weakest ? formatPercent(report.weakest.rate!) : undefined}
      note={
        report.weakest
          ? t('progress.groups.weakest', {
              group: weakestGroupLabel(t, report.weakest, view.sourceTitles),
            })
          : t('progress.groups.noWeakest')
      }
    >
      {report.weakest && report.weakest.dimension !== dimension && (
        <button
          type="button"
          className="-mt-3 flex min-h-11 w-fit items-center rounded-full text-ui font-medium text-accent-text underline-offset-4 hover:underline"
              onClick={() => setDimension(report.weakest!.dimension)}
            >
              {t('progress.groups.showWeakest', {
                dimension: t(`progress.groups.dimensions.${report.weakest.dimension}`),
              })}
        </button>
      )}
      <Select
        className="max-w-72"
        label={t('progress.groups.dimension')}
        value={dimension}
        onValueChange={(v) => setDimension(v as RetentionDimension)}
        options={RETENTION_DIMENSIONS.map((d) => ({
          value: d,
          label: t(`progress.groups.dimensions.${d}`),
        }))}
      />
      {groups.length === 0 ? (
        <p className="text-ui text-fg-muted">{t('progress.groups.empty')}</p>
      ) : (
        <ul
          className="-mx-2 flex flex-col gap-1"
          aria-label={t('progress.groups.listLabel', { dimension: dimLabel })}
        >
          {groups.map((g) => {
            const name = label(g);
            const answers = t('progress.answers', { count: g.n });
            const interval =
              g.enough && g.ci
                ? t('progress.groups.interval', {
                    low: formatPercent(g.ci.low),
                    high: formatPercent(g.ci.high),
                  })
                : null;
            const row = (
              <li
                key={g.key}
                tabIndex={0}
                aria-label={
                  g.enough && g.ci
                    ? t('progress.groups.row', {
                        label: name,
                        rate: formatPercent(g.rate!),
                        answers,
                        low: formatPercent(g.ci.low),
                        high: formatPercent(g.ci.high),
                      })
                    : t('progress.groups.rowFew', { label: name, answers })
                }
                className="flex flex-col gap-1.5 rounded-control px-2 py-2 hover:bg-hover"
              >
                <div aria-hidden="true" className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-ui text-fg">{name}</span>
                  <span className="tabular shrink-0 text-meta">
                    <span className={g.enough ? 'font-medium text-fg' : 'text-fg-muted'}>
                      {rateText(t, g)}
                    </span>
                    <span className="text-fg-muted"> · {answers}</span>
                  </span>
                </div>
                <RetentionBar stat={g} />
              </li>
            );
            return interval ? (
              <Tooltip key={g.key} content={interval} side="top">
                {row}
              </Tooltip>
            ) : (
              row
            );
          })}
        </ul>
      )}
    </KeySection>
  );
}

function SeriesSection({ view }: { view: ProgressView }) {
  const { t } = useTranslation();
  const { series } = view.report;
  // The same "learned now" number as Genel and Profil (word stages), not the cumulative
  // "ever learned" of the series, so the screens agree (v0.5.1).
  const stages = useWordStages();
  const total = stages?.learnedTotal ?? series.at(-1)?.learnedTotal ?? 0;
  return (
    <KeySection id="series-title" title={t('progress.series.title')} className="lg:col-span-2">
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-ui font-medium text-fg">{t('progress.series.learnedTitle')}</h3>
            <p className="tabular text-meta text-fg-muted">
              {t('progress.series.learnedTotal', { count: total })}
            </p>
          </div>
          <LearnedChart series={series} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-ui font-medium text-fg">{t('progress.series.retentionTitle')}</h3>
            <p className="text-meta text-fg-muted">{t('progress.series.retentionHint')}</p>
          </div>
          <RetentionLineChart series={series} />
        </div>
      </div>
      <SeriesTable series={series} />
    </KeySection>
  );
}
