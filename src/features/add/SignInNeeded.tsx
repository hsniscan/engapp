// A guest at a step that needs the server (an article, word extraction, a generated text): one
// line that says exactly what needs the account, why, and the Google button. Reading and adding
// words by hand never send a guest here.
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { logError } from '@/data';
import { useAuth } from '@/features/auth/session';
import { Button, Card } from '@/ui';

export function SignInNeeded({
  title,
  body,
  children,
  testId,
  plain = false,
}: {
  title: string;
  body?: string;
  /** More ways on, under the button (e.g. "Metni kopyala-yapıştır"). */
  children?: ReactNode;
  testId?: string;
  /** Without its own field: it already stands in one (the Ekle sheet's word card). */
  plain?: boolean;
}) {
  const { t } = useTranslation();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const signIn = async () => {
    setBusy(true);
    try {
      await auth.signIn();
    } catch (e) {
      void logError(e, 'signInNeeded');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      tone={plain ? 'plain' : 'default'}
      padding={plain ? 'none' : 'md'}
      className="flex flex-col gap-3"
      data-testid={testId}
    >
      <p
        className={plain ? 'text-ui text-fg-muted' : 'text-lead font-semibold text-fg'}
        data-testid="signin-needed-title"
      >
        {title}
      </p>
      {body && <p className="text-ui text-fg-muted">{body}</p>}
      <div className={plain ? 'flex flex-col gap-2' : 'flex flex-col gap-2 pt-1 sm:flex-row'}>
        <Button
          variant={plain ? 'primary' : 'tonal'}
          size={plain ? 'lg' : 'md'}
          leadingIcon="google"
          loading={busy}
          onClick={() => void signIn()}
        >
          {t('capture.signInCta')}
        </Button>
        {children}
      </div>
    </Card>
  );
}
