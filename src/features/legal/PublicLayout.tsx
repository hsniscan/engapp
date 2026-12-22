import { useEffect, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { Link } from 'react-router';
import { Logo, buttonClasses } from '@/ui';

/**
 * Frame of the public pages (/gizlilik, /privacy, /hesap-sil): no app navigation, readable
 * without an account and without the local database. "Back to the app" is a full page load,
 * so the app shell starts from scratch (auth linking, sync) after a page that may have
 * started a session on its own.
 */
export function PublicLayout({
  t,
  lang,
  children,
}: {
  t: TFunction;
  lang: 'tr' | 'en';
  children: ReactNode;
}) {
  useEffect(() => {
    const prev = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = prev;
    };
  }, [lang]);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-fg">
      <header className="safe-top">
        <div className="mx-auto flex w-full max-w-(--page-reading) flex-wrap items-center justify-between gap-x-4 px-4 py-3 sm:px-6">
          <a href="/" className="flex min-h-11 items-center rounded-control">
            <Logo size={28} />
          </a>
          <a href="/" className={buttonClasses({ variant: 'ghost', size: 'sm', wrap: true, className: '-mx-3.5' })}>
            {t('legal.toApp')}
          </a>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-(--page-reading) flex-1 px-4 pt-8 pb-14 sm:px-6 md:pt-12">
        {children}
      </main>
      <footer>
        <nav
          aria-label={t('legal.footerNav')}
          className="mx-auto flex w-full max-w-(--page-reading) flex-wrap gap-x-6 px-4 pt-3 pb-8 text-ui sm:px-6"
        >
          <Link to="/gizlilik" className="inline-flex min-h-11 items-center text-fg-muted hover:text-fg">
            {t('legal.privacyLink')}
          </Link>
          <Link to="/privacy" className="inline-flex min-h-11 items-center text-fg-muted hover:text-fg">
            {t('legal.privacyEnLink')}
          </Link>
          <Link to="/hesap-sil" className="inline-flex min-h-11 items-center text-fg-muted hover:text-fg">
            {t('legal.deleteLink')}
          </Link>
        </nav>
      </footer>
    </div>
  );
}
