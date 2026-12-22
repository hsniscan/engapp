import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Card, PageFrame } from '@/ui';
import { useBackTo } from './cameFrom';

const SOURCES = [
  { key: 'cefrj', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj' },
  { key: 'octanove', url: 'https://github.com/openlanguageprofiles/olp-en-cefrj' },
  { key: 'wordfreq', url: 'https://github.com/rspeer/wordfreq' },
  // v0.5.3 (ADR 0074): example sentences and the phrasal verb list.
  { key: 'tatoeba', url: 'https://tatoeba.org/downloads' },
  { key: 'wiktionary', url: 'https://en.wiktionary.org/wiki/Category:English_phrasal_verbs' },
] as const;

/**
 * Settings → Hakkında → Kaynaklar: attribution of the word lists and frequency data behind
 * word levels (required by their licences: CEFR-J asks for citation, Octanove and wordfreq are
 * CC BY-SA 4.0), of the Tatoeba example sentences (CC BY 2.0 FR) and of the Wiktionary phrasal
 * verb list (CC BY-SA 4.0). docs/licenses.md has the full record.
 */
export function SourcesPage() {
  const { t } = useTranslation();
  const back = useBackTo('about');
  return (
    <PageFrame
      width="reading"
      title={t('sources.title')}
      description={t('sources.intro')}
      back={back}
    >
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-3" aria-label={t('sources.title')}>
          {SOURCES.map(({ key, url }) => (
            <li key={key}>
              <Card className="flex flex-col gap-2">
                <h2 className="text-body font-semibold text-fg">
                  {t(`sources.${key}.name`)}
                </h2>
                <p className="text-ui text-fg-muted">{t(`sources.${key}.what`)}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-meta">
                  <dt className="text-fg-subtle">{t('sources.license')}</dt>
                  <dd className="text-fg">{t(`sources.${key}.license`)}</dd>
                </dl>
                <p lang="en" className="text-meta wrap-anywhere text-fg-muted italic">
                  {t(`sources.${key}.cite`)}
                </p>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-11 items-center gap-1 self-start text-ui font-medium text-accent-text underline-offset-4 hover:underline"
                >
                  {t('sources.link')}
                  <span aria-hidden="true">↗</span>
                </a>
              </Card>
            </li>
          ))}
          <li>
            <Card className="flex flex-col gap-2">
              <h2 className="text-body font-semibold text-fg">
                {t('sources.derived.name')}
              </h2>
              <p className="text-ui text-fg-muted">{t('sources.derived.what')}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-meta">
                <dt className="text-fg-subtle">{t('sources.license')}</dt>
                <dd className="text-fg">{t('sources.derived.license')}</dd>
              </dl>
            </Card>
          </li>
        </ul>
        <section aria-labelledby="sources-ai" className="flex flex-col gap-1.5 px-2 pt-6">
          <h2 id="sources-ai" className="text-body font-semibold text-fg">
            {t('sources.aiTitle')}
          </h2>
          <p className="text-ui text-fg-muted">{t('sources.aiBody')}</p>
        </section>
        <section aria-labelledby="sources-word-bank" className="flex flex-col gap-1.5 px-2 pt-6">
          <h2 id="sources-word-bank" className="text-body font-semibold text-fg">
            {t('sources.wordBankTitle')}
          </h2>
          <p className="text-ui text-fg-muted">{t('sources.wordBankBody')}</p>
          <Link
            to="/decks?tab=bank"
            className="inline-flex min-h-11 items-center gap-1 self-start text-ui font-medium text-accent-text underline-offset-4 hover:underline"
          >
            {t('wordBank.entryLink')}
          </Link>
        </section>
        <section aria-labelledby="sources-examples" className="flex flex-col gap-1.5 px-2 pt-6">
          <h2 id="sources-examples" className="text-body font-semibold text-fg">
            {t('sources.examplesTitle')}
          </h2>
          <p className="text-ui text-fg-muted">{t('sources.examplesBody')}</p>
        </section>
      </div>
    </PageFrame>
  );
}
