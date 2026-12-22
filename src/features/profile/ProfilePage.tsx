// /profile (ADR 0092): who you are and where the words are kept, the streak in one quiet line,
// then plain rows: İlerleme, Hedefler, Seviye, İlgi alanları, Bildiğim kelimeler, Ayarlar and
// Eşitleme. "Tüm kelimelerim" is the Kelimeler place itself. The old
// ?edit=goals link forwards to İlerleme.
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router';
import { db } from '@/data';
import { scanWhere } from '@/data/scan';
import { Avatar } from '@/features/auth/Avatar';
import { useAuth } from '@/features/auth/session';
import { syncTitle } from '@/features/auth/syncText';
import { formatSince } from '@/features/auth/time';
import { formatDate, useLevelOverview } from '@/features/leveltest/levelText';
import { StorageNotice } from '@/features/settings/StorageNotice';
import { useAppSettings } from '@/features/settings/useAppSettings';
import { formatNumber } from '@/features/stats/format';
import { useWordStages } from '@/features/stats/useWordStages';
import { useSyncStatus } from '@/sync/status';
import { buttonClasses, cn, Icon, ListGroup, ListRow, PageFrame, Skeleton, SyncStatus } from '@/ui';
import { cameFrom } from '@/features/settings/cameFrom';
import { StreakLine } from './StreakLine';

export function ProfilePage() {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const auth = useAuth();
  if (params.get('edit') === 'goals') return <Navigate to="/progress?edit=goals" replace />;
  const signedIn = auth.status === 'signed_in' && auth.user;
  const name = signedIn
    ? (auth.user!.name ?? auth.user!.email ?? t('auth.noName'))
    : t('profile.home.guestName');

  return (
    <PageFrame
      width="reading"
      title={name}
      tabTitle={t('pageTitle.profile')}
      description={
        auth.status === 'loading' ? (
          <Skeleton className="h-4 w-40" />
        ) : signedIn ? (
          t('profile.home.signedInGoogle')
        ) : (
          t('profile.home.guestLine')
        )
      }
      actions={
        signedIn ? (
          <Avatar src={auth.user!.avatarUrl} name={name} size={56} />
        ) : auth.status === 'guest' ? (
          <Link to="/auth" className={buttonClasses({ variant: 'secondary' })}>
            {t('profile.home.signIn')}
          </Link>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-8">
        <SyncAlert />
        <StreakLine />
        <Shortcuts />
        <StorageNotice />
      </div>
    </PageFrame>
  );
}

/**
 * Bugün has no sync pill (design 4.1), so on phones Profil is where a sync problem shows:
 * quiet when fine (the row at the bottom), explicit when not (this card at the top). A refused
 * daily quota (ADR 0060/0070) says plainly that the changes are safe and go tomorrow.
 */
function SyncAlert() {
  const { t } = useTranslation();
  const sync = useSyncStatus();
  if (sync.mode !== 'account' || sync.state !== 'error') return null;
  const quota = sync.error === 'quota';
  return (
    <div role="status">
      <Link
        to="/settings/hesap#senkron"
        data-testid="profile-sync-alert"
        className={cn(
          'flex min-h-16 items-center gap-3 rounded-card px-5 py-4 transition-colors duration-(--duration-micro) hover:brightness-[0.98]',
          quota ? 'bg-warn-soft text-warn-text' : 'bg-danger-soft text-danger-text',
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-body font-semibold">
            {quota ? t('sync.quota') : t('sync.error')}
          </span>
          <span className="text-ui">
            {quota
              ? t('syncPanel.quotaHint')
              : sync.stuck > 0
                ? t('syncPanel.stuck', { count: sync.stuck })
                : t('syncPanel.errorHint')}
          </span>
        </span>
        <Icon name="chevron-right" size={18} className="shrink-0" />
      </Link>
    </div>
  );
}

function Shortcuts() {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const stages = useWordStages();
  const known = useLiveQuery(async () => {
    const rows = await scanWhere(db.known_terms, (k) => k.deleted_at === null);
    return new Set(rows.map((k) => k.term_norm)).size;
  }, []);
  const muted = settings?.muted_topics ?? [];
  const interests = (settings?.interests ?? []).filter((k) => !muted.includes(k));
  return (
    <nav aria-label={t('profile.home.shortcuts')}>
      <h2 className="sr-only">{t('profile.home.shortcuts')}</h2>
      <div className="flex flex-col gap-3">
        <ListGroup lines={false}>
          <ListRow
            to="/progress"
            title={t('profile.home.progress')}
            description={
              stages
                ? t('profile.home.learned', {
                    count: stages.learnedTotal,
                    formatted: formatNumber(stages.learnedTotal),
                  })
                : undefined
            }
          />
          <ListRow to="/progress?edit=goals" title={t('profile.home.goals')} />
          <LevelRow />
          <ListRow
            to="/settings/ilgi-alanlari"
            title={t('profile.home.interestsTitle')}
            description={
              !settings
                ? undefined
                : interests.length
                  ? interests.map((k) => t(`topics.${k}`, { defaultValue: k })).join(', ')
                  : t('profile.home.interestsNone')
            }
          />
          <ListRow
            to="/settings/bilinen-kelimeler"
            state={cameFrom('profile')}
            title={t('profile.home.knownWords')}
            meta={known === undefined ? undefined : formatNumber(known)}
          />
        </ListGroup>
        <ListGroup lines={false}>
          <ListRow to="/settings" title={t('profile.home.settings')} />
          <SyncRow />
        </ListGroup>
      </div>
    </nav>
  );
}

function LevelRow() {
  const { t } = useTranslation();
  const overview = useLevelOverview();
  // Never show the default "B1" as if it were measured (v0.5.1). An unreliable test leaves the
  // level unmeasured too (v0.5.2, B4): it gets its own hint instead of a big "B1".
  const measured = overview ? overview.source !== 'default' : false;
  const line = !overview
    ? undefined
    : !measured
      ? overview.testCount > 0
        ? t('profile.home.unreliableHint')
        : t('profile.home.unmeasuredHint')
      : overview.updatedAt
        ? t(`profile.home.source.${overview.source}`, { date: formatDate(overview.updatedAt) })
        : undefined;
  return (
    <ListRow
      to={measured ? '/settings/seviye' : '/level-test'}
      title={t('profile.home.levelSection')}
      description={line}
      meta={
        overview && (
          <span data-testid="profile-level">
            {measured ? overview.level : t('profile.home.unmeasured')}
          </span>
        )
      }
    />
  );
}

function SyncRow() {
  const { t } = useTranslation();
  const sync = useSyncStatus();
  // A failure is said once, by the card at the top (SyncAlert); the row keeps the last good time.
  const failed = sync.mode === 'account' && sync.state === 'error';
  const line =
    sync.mode === 'account' && sync.lastSyncAt && (failed || sync.state === 'synced')
      ? t('syncPanel.lastSync', { when: formatSince(sync.lastSyncAt) })
      : failed
        ? undefined
        : syncTitle(t, sync);
  return (
    <ListRow
      to="/settings/hesap#senkron"
      title={t('profile.home.sync')}
      description={line}
      trailing={
        sync.mode === 'account' && !failed && sync.state !== 'synced' ? (
          <SyncStatus state={sync.state} pendingCount={sync.pending} />
        ) : undefined
      }
    />
  );
}
