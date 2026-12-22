// Where a guest's words live, as one calm notice in Profil (v0.5.3 A5, ADR 0072). It replaces
// the 15-second warning toast that used to cover the first study card. Web: shown while the
// browser has not agreed to keep the data; the Android app: always for a guest (the data goes
// with an uninstall). "Yedek al" downloads at once ("Giriş yap" is at the top of Profil);
// "Gizle" hides it for 30 days. Ayarlar → Veri keeps the full storage row and "İzin iste".
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/session';
import { isNativeApp } from '@/native/platform';
import { Button, Card } from '@/ui';
import { downloadBackup } from './backupActions';
import { flags, useStorageInfo } from './platform';
import { shouldShowStorageNotice } from './storageNoticeRule';

const HIDE_KEY = 'storageNotice.hiddenAt';

export function StorageNotice({ native = isNativeApp() }: { native?: boolean }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const storage = useStorageInfo();
  const [hiddenAt, setHiddenAt] = useState(() => {
    const raw = Number(flags.get(HIDE_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  });
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const guest = auth.status === 'guest' || auth.status === 'unavailable';
  if (!shouldShowStorageNotice({ guest, native, persisted: storage.persisted, hiddenAt, now }))
    return null;
  return (
    <Card
      as="section"
      aria-labelledby="storage-notice-title"
      data-testid="storage-notice"
      className="flex flex-col gap-1.5 [--field:var(--canvas)]"
    >
      <h2 id="storage-notice-title" className="text-body font-semibold text-fg">
        {native ? t('storage.appGuestTitle') : t('storage.noticeTitle')}
      </h2>
      <p className="text-ui text-fg-muted">
        {native ? t('storage.appGuest') : t('storage.noticeBody')}
      </p>
      <div className="-mb-1 mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            await downloadBackup();
            setBusy(false);
          }}
        >
          {t('backup.download')}
        </Button>
        <Button
          variant="ghost"
          aria-label={`${t('storage.noticeTitle')}: ${t('storage.noticeHide')}`}
          onClick={() => {
            const at = Date.now();
            flags.set(HIDE_KEY, String(at));
            setHiddenAt(at);
          }}
        >
          {t('storage.noticeHide')}
        </Button>
      </div>
    </Card>
  );
}
