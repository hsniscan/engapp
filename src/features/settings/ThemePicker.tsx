// Sistem / Açık / Koyu: the one theme choice, in Ayarlar → Görünüm and in the reader's settings.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ThemePref } from '@/domain/types';
import { SegmentedControl } from '@/ui';
import { setTheme } from './themeSync';
import { useAppSettings } from './useAppSettings';

export function ThemePicker() {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const [pref, setPref] = useState<ThemePref | null>(null);
  return (
    <SegmentedControl<ThemePref>
      legend={t('theme.label')}
      rowLabel
      value={pref ?? settings?.theme ?? 'system'}
      onValueChange={(v) => {
        setPref(v);
        void setTheme(v).then(() => setPref(null));
      }}
      options={[
        { value: 'system', label: t('theme.system') },
        { value: 'light', label: t('theme.light') },
        { value: 'dark', label: t('theme.dark') },
      ]}
    />
  );
}
