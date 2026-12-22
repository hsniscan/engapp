import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { logError } from '@/data';
import { Button, Card, Spinner } from '@/ui';
import { AccountPanel } from './AccountPanel';
import { useLinkState } from './link';
import { useAuth } from './session';

function readOAuthReturn(): { hasCode: boolean; error: string | null } {
  if (typeof window === 'undefined') return { hasCode: false, error: null };
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const error =
    q.get('error_description') ?? h.get('error_description') ?? q.get('error') ?? h.get('error');
  return { hasCode: q.has('code') || h.has('access_token'), error };
}

/** /auth — Google sign-in or guest. Also the OAuth return target (finishes and goes home). */
export function AuthPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const link = useLinkState();
  const navigate = useNavigate();
  const [oauth] = useState(readOAuthReturn);
  const [redirecting, setRedirecting] = useState(false);
  const [startError, setStartError] = useState(false);

  const linking =
    link.phase === 'checking' ||
    link.phase === 'applying' ||
    link.phase === 'choose' ||
    link.phase === 'error';
  // Back from Google: once the account is linked, continue to the home screen.
  useEffect(() => {
    if (oauth.hasCode && auth.status === 'signed_in' && !linking)
      void navigate('/', { replace: true });
  }, [oauth.hasCode, auth.status, linking, navigate]);

  const signIn = async () => {
    setStartError(false);
    setRedirecting(true);
    try {
      await auth.signIn();
      // The web flow leaves the page; the Android app's native sheet returns here (signed in,
      // closed or refused), so the button must not keep spinning.
      setRedirecting(false);
    } catch (e) {
      void logError(e, 'auth.signIn');
      setRedirecting(false);
      setStartError(true);
    }
  };

  const finishing =
    (oauth.hasCode && (auth.status === 'loading' || auth.status === 'signed_in')) ||
    (auth.status === 'signed_in' && linking && link.phase !== 'choose');

  const signedIn = auth.status === 'signed_in' && !finishing;
  const lead = signedIn || finishing ? null : auth.available ? 'auth.lead' : 'auth.unavailableBody';

  return (
    <div className="mx-auto w-full max-w-(--page-wide) px-4 pt-12 pb-12 sm:px-6 md:pt-10 lg:px-10">
      <div className="flex max-w-(--page-reading) flex-col">
        <h1 className="px-2 font-serif text-page text-balance text-ink">
          {signedIn ? t('auth.signedInTitle') : t('auth.heading')}
        </h1>
        {lead && <p className="mt-3 px-2 text-body text-fg-muted">{t(lead)}</p>}

        {finishing ? (
          <div role="status" className="mt-8 flex items-center gap-3 px-2 text-fg-muted">
            <Spinner size={20} />
            <p className="text-ui">
              {link.phase === 'checking' || link.phase === 'applying'
                ? t('account.checking')
                : t('auth.finishing')}
            </p>
          </div>
        ) : signedIn ? (
          <>
            <Card padding="none" className="mt-8">
              <AccountPanel />
            </Card>
            <Button size="lg" fullWidth wrap className="mt-8" onClick={() => void navigate('/')}>
              {t('nav.backHome')}
            </Button>
          </>
        ) : !auth.available ? (
          <Button size="lg" fullWidth wrap className="mt-10" onClick={() => void navigate('/')}>
            {t('auth.guest')}
          </Button>
        ) : (
          <>
            {oauth.error && (
              <p
                role="alert"
                className="mt-6 rounded-control bg-danger-soft px-4 py-3 text-ui text-danger-text"
              >
                <strong className="font-semibold">{t('auth.failed')}.</strong>{' '}
                {t('auth.failedBody', { message: oauth.error })}
              </p>
            )}
            <Button
              size="lg"
              leadingIcon="google"
              fullWidth
              wrap
              className="mt-10"
              loading={redirecting || auth.status === 'loading'}
              onClick={() => void signIn()}
            >
              {redirecting ? t('auth.redirecting') : t('auth.google')}
            </Button>
            {startError && (
              <p role="alert" className="mt-3 text-ui text-danger-text">
                {t('auth.startFailed')}
              </p>
            )}
            <Button
              variant="ghost"
              size="lg"
              fullWidth
              wrap
              className="mt-2"
              onClick={() => void navigate('/')}
            >
              {t('auth.guest')}
            </Button>
            <p className="mt-8 px-2 text-meta text-fg-muted">{t('auth.privacy')}</p>
          </>
        )}
      </div>
    </div>
  );
}
