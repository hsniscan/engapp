// The streak on Profil: seven quiet bars for the last seven days and one line under them, the
// same as at the foot of Bugün (ADR 0092). The full calendar is on İlerleme.
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { getHeatmap, getStreakSummary } from '@/data';
import { heatLabel } from '@/features/stats/heatLabel';
import { HeatStrip, Skeleton, type HeatLevel } from '@/ui';

const LEVELS: HeatLevel[] = ['empty', 'active', 'completed'];

export function StreakLine() {
  const { t } = useTranslation();
  const data = useLiveQuery(async () => {
    const [streak, weeks] = await Promise.all([getStreakSummary(), getHeatmap(Date.now(), 2)]);
    const days = weeks
      .flat()
      .filter((c) => !c.future)
      .slice(-7);
    return { streak, days };
  }, []);
  if (!data) return <Skeleton className="mx-2 h-10" />;
  const { streak: s, days } = data;
  if (s.totalActiveDays === 0)
    return <p className="px-2 text-ui text-fg-muted">{t('profile.home.noStudyYet')}</p>;
  const active = days.filter((d) => d.reviews > 0).length;
  return (
    <div className="flex flex-col gap-3 px-2" data-testid="profile-streak">
      <HeatStrip
        label={t('progressGlance.weekLabel', { count: active })}
        days={days.map((d) => ({ level: LEVELS[d.level] ?? 'empty', label: heatLabel(t, d) }))}
      />
      <p className="text-ui text-fg-muted">
        {t('profile.home.streakLine', { count: s.currentStreak })}{' '}
        {s.todayActive ? t('stats.currentStreakToday') : t('stats.currentStreakPending')}
      </p>
    </div>
  );
}
