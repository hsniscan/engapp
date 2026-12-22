import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogClose } from '@/ui';
import { flags, isIosSafari, isStandalone } from './platform';

const SEEN_KEY = 'iosInstallGuide.seen';

/** The three Safari steps. Also used inline in Settings → Uygulama. */
export function IosInstallSteps() {
  const { t } = useTranslation();
  const steps = [t('install.ios.step1'), t('install.ios.step2'), t('install.ios.step3')];
  return (
    <ol className="flex list-decimal flex-col gap-3 pl-5 text-body text-fg marker:text-fg-muted">
      {steps.map((text) => (
        <li key={text} className="pl-1">
          {text}
        </li>
      ))}
    </ol>
  );
}

/**
 * First open on iPhone Safari (not installed): explain "Ana Ekrana Ekle". Safari may delete
 * data of sites that are not on the home screen after a few weeks without use.
 */
export function IosInstallGuide({ force = false }: { force?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (force || (isIosSafari() && !isStandalone() && !flags.get(SEEN_KEY))) {
      const id = setTimeout(() => setOpen(true), 800);
      return () => clearTimeout(id);
    }
  }, [force]);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) flags.set(SEEN_KEY, '1');
      }}
      variant="sheet"
      title={t('install.ios.title')}
      description={t('install.ios.why')}
      footer={
        <DialogClose asChild>
          <Button>{t('install.ios.ok')}</Button>
        </DialogClose>
      }
    >
      <IosInstallSteps />
    </Dialog>
  );
}
