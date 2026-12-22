// İlerleme → Genel: "Öğrendiğin kelimeler" (learning model, plan/ogrenme-modeli.md §2.4–2.5).
// The headline counts words whose recognition card is Öğrenildi or Kalıcı; the bar shows every
// started word by stage in the ONE stage scale; "Zaten bildiğin kelimeler" stands apart and
// never adds to the count.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cameFrom } from '@/features/settings/cameFrom';
import { cn, Icon, Skeleton, StageBar, stageBg } from '@/ui';
import { formatNumber, formatPercent } from './format';
import { KeySection } from './KeySection';
import { useWordStages } from './useWordStages';

const STAGES = ['learning', 'consolidating', 'learned', 'mastered'] as const;

export function StagesSection() {
  const { t } = useTranslation();
  const s = useWordStages();
  if (!s) {
    return (
      <div className="px-2" aria-busy="true">
        <Skeleton lines={4} />
      </div>
    );
  }
  const started = STAGES.reduce((n, k) => n + s[k], 0);
  return (
    <KeySection
      id="stages-title"
      testId="word-stages"
      title={t('stats.overview.stagesTitle')}
      value={formatNumber(s.learnedTotal)}
      valueTestId="learned-total"
      unit={s.weekDelta > 0 ? t('stats.overview.weekDelta', { count: s.weekDelta }) : undefined}
      note={t(started === 0 ? 'stats.overview.stagesEmpty' : 'stats.overview.stagesRule')}
    >
      {started > 0 && (
        <div className="flex flex-col gap-4">
          <StageBar counts={s} stages={STAGES} legend={false} />
          <ul
            aria-label={t('stats.overview.stagesBarLabel')}
            className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-8 gap-y-2"
          >
            {STAGES.map((k) => (
              <li
                key={k}
                className="flex min-w-0 flex-wrap items-center gap-x-2 text-ui"
                title={t(`stats.overview.stageHint.${k}`)}
              >
                <span
                  aria-hidden="true"
                  className={cn('size-2.5 shrink-0 rounded-full', stageBg[k])}
                />
                <span className="text-fg-muted">{t(`ui.stage.${k}`)}</span>
                <span className="tabular ml-auto font-semibold text-fg">
                  {formatNumber(s[k])}
                  <span className="sr-only">
                    {' '}
                    ({formatPercent(s[k] / started)}) · {t(`stats.overview.stageHint.${k}`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {s.active > 0 && (
        <p className="text-ui text-fg-muted">{t('stats.overview.active', { count: s.active })}</p>
      )}

      <Link
        to="/settings/bilinen-kelimeler"
        state={cameFrom('progress')}
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-control px-2 py-2 hover:bg-hover"
        data-testid="already-known"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-body font-medium text-fg">
            {t('stats.overview.alreadyKnown')}:{' '}
            <span className="tabular">{formatNumber(s.alreadyKnown)}</span>
          </span>
          <span className="text-meta text-fg-muted">{t('stats.overview.alreadyKnownHint')}</span>
        </span>
        <Icon name="chevron-right" size={18} className="shrink-0 text-fg-subtle" />
      </Link>
    </KeySection>
  );
}
