import { useTranslation } from 'react-i18next';

/** Permanent note on both import panels (plan, "Gizlilik uyarısı"). */
export function ImportPrivacyNote() {
  const { t } = useTranslation();
  return (
    <p className="mb-5 px-2 text-ui text-fg-muted">
      <strong className="font-semibold text-fg">{t('importer.privacy')}</strong>{' '}
      {t('importer.privacyWhy')}
    </p>
  );
}
