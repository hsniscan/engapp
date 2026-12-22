// The article of one address: fetched through fetch-article, then shown with TextResult; a
// failure gets its own Turkish message and the copy-paste way, plus an optional fallback
// (the share screen keeps its title-only actions there).
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Spinner, buttonClasses } from '@/ui';
import { TextResult } from './TextResult';
import { useArticleFetch, type ArticleError } from './useArticle';

const RETRYABLE: readonly ArticleError[] = ['offline', 'fetch_failed', 'generic'];

export function ArticleFetch({
  url,
  fetcher,
  fallback,
}: {
  url: string;
  fetcher?: Parameters<typeof useArticleFetch>[0];
  /** Shown under the failure message (title-only actions of a shared link). */
  fallback?: ReactNode;
}) {
  const { t } = useTranslation();
  const { state, run } = useArticleFetch(fetcher);

  useEffect(() => {
    run(url);
  }, [url, run]);

  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 px-2 text-body text-fg-muted">
        <Spinner size={16} /> {t('article.fetching')}
      </p>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-col gap-5" data-testid="article-error">
        <div className="flex flex-col gap-2 px-2">
          <h2 className="text-body font-semibold text-fg">{t('article.failTitle')}</h2>
          <p role="alert" className="text-body text-fg" data-testid="article-error-message">
            {t(`article.errors.${state.error}`)}
          </p>
          <p className="text-ui text-fg-muted">{t('article.pasteHint')}</p>
          <div className="-mx-2 mt-3 flex flex-col gap-2 sm:flex-row">
            <Link to="/add?tab=paste" className={buttonClasses({ wrap: true })} data-testid="article-paste">
              {t('article.pasteCta')}
            </Link>
            {RETRYABLE.includes(state.error) && (
              <Button variant="ghost" onClick={() => run(url, { retry: true })}>
                {t('article.retry')}
              </Button>
            )}
          </div>
        </div>
        {fallback}
      </div>
    );
  }

  const a = state.article;
  const meta = [a.byline, a.site].filter(Boolean).join(' · ') || null;
  const notes = (
    <>
      {a.truncated && <p className="px-2 text-ui text-fg-muted">{t('article.truncated')}</p>}
      {a.lang && !a.lang.startsWith('en') && (
        <p className="px-2 text-ui text-fg">{t('article.notEnglish')}</p>
      )}
    </>
  );
  return (
    <TextResult
      kind="article"
      title={a.title}
      meta={meta}
      paragraphs={a.paragraphs}
      sourceUrl={a.url}
      notes={notes}
    />
  );
}
