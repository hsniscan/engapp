// The chosen mnemonic as a hint on the front of a card (v0.3 İP2): hidden until tapped, because
// it gives the meaning away. The back shows it in MnemonicCard (features/review/StudyCards).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id } from '@/domain/types';
import { cn } from '@/ui';
import { useMnemonic } from './hooks';

/**
 * Front of a struggling card: a "Anımsatıcıyı göster" button
 * that shows the mnemonic in place. Clicks do not reach the card (no flip).
 */
export function MnemonicHint({ senseId, className }: { senseId: Id | null | undefined; className?: string }) {
  const { t } = useTranslation();
  const text = useMnemonic(senseId);
  const [shown, setShown] = useState(false);
  if (!text) return null;
  return (
    <div className={cn('w-full max-w-md text-center', className)} onClick={(e) => e.stopPropagation()}>
      {shown ? (
        <p lang="tr" role="status" className="text-ui text-fg-muted">
          <span className="font-medium text-fg">{t('mnemonic.cardLabel')}:</span> {text}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setShown(true)}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-ui font-medium text-accent-text underline-offset-2 hover:underline"
        >
          {t('mnemonic.showHint')}
        </button>
      )}
    </div>
  );
}
