// One quiet line about a text's Turkish that is not there yet (decision 0095): what is sent
// where, how far it is, what stopped it and the way on. Under the reader's top bar and in the
// sentence view of its sheet.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { logError } from '@/data';
import { useAuth } from '@/features/auth/session';
import { Button, cn, ProgressBar } from '@/ui';

/** invite: nothing asked for yet · more: a part of a long text is ready · colours: none to show. */
export type NoteState = 'invite' | 'busy' | 'more' | 'offline' | 'signin' | 'limit' | 'error' | 'colours';

export function AnalysisNote({
  state,
  sending,
  progress,
  onAsk,
  className,
}: {
  state: NoteState;
  /** Say that the text goes to the AI service (the user's own text). */
  sending: boolean;
  progress?: { done: number; total: number };
  onAsk: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const signIn = async () => {
    setBusy(true);
    try {
      await auth.signIn();
    } catch (e) {
      void logError(e, 'reader.analysis.signIn');
    } finally {
      setBusy(false);
    }
  };
  const action =
    state === 'invite' ? 'prepare' : state === 'more' ? 'more' : state === 'offline' || state === 'error' ? 'retry' : null;
  return (
    <div className={cn('flex flex-col gap-2', className)} data-testid="analysis-note" data-state={state}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p role="status" className="min-w-[min(100%,12rem)] flex-1 text-ui text-fg-muted">
          {t(`reader.analysis.${state}`)}
          {sending && (state === 'invite' || state === 'busy') && <> {t('reader.analysis.sending')}</>}
        </p>
        {action && (
          <Button variant="secondary" size="sm" wrap onClick={onAsk}>
            {t(`reader.analysis.action.${action}`)}
          </Button>
        )}
        {state === 'signin' && (
          <Button variant="secondary" size="sm" wrap leadingIcon="google" loading={busy} onClick={() => void signIn()}>
            {t('capture.signInCta')}
          </Button>
        )}
      </div>
      {state === 'busy' && progress && (
        <ProgressBar
          value={progress.done}
          max={progress.total}
          label={t('reader.analysis.progress')}
          valueText={t('reader.analysis.progressText', progress)}
        />
      )}
    </div>
  );
}
