import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useMatches, useOutlet } from 'react-router';
import { AddSheet } from '@/features/add/AddSheet';
import { openAddSheet, useAddSheetOpen } from '@/features/add/addSheetStore';
import { ImportJobNotices } from '@/features/import/ImportJobNotices';
import { IosInstallGuide } from '@/features/settings/IosInstallGuide';
import { useCurrentTabTitle } from '@/lib/tabTitle';
import { AppShell } from '@/ui';
import { isImmersive, navSectionOf, pageTitleOf } from './routeHandle';
import { SyncIndicator, SyncServices } from './SyncIndicator';

export type { RouteHandle } from './routeHandle';

export function RootLayout() {
  const matches = useMatches();
  const location = useLocation();
  const outlet = useOutlet();
  const addOpen = useAddSheetOpen();
  const { t } = useTranslation();
  const handles = matches.map((m) => m.handle);
  const routeTitle = pageTitleOf(matches, t);
  const heading = useCurrentTabTitle();
  const title = heading ? t('pageTitle.app', { title: heading }) : routeTitle;
  useEffect(() => {
    document.title = title;
  }, [title]);
  const immersive = isImmersive(handles, new URLSearchParams(location.search));
  return (
    <>
      <AppShell
        immersive={immersive}
        syncSlot={<SyncIndicator />}
        onAdd={openAddSheet}
        addOpen={addOpen}
        addSection={navSectionOf(handles) === 'add'}
      >
        {outlet}
      </AppShell>
      <SyncServices />
      <ImportJobNotices />
      {!immersive && <AddSheet />}
      {!immersive && <IosInstallGuide />}
    </>
  );
}
