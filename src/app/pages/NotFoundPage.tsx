import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EmptyState, PageFrame, buttonClasses } from '@/ui';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <PageFrame width="reading" title={t('notFound.title')} hideTitle>
      <EmptyState
        pageTitle
        title={t('notFound.title')}
        description={t('notFound.body')}
        action={
          <Link to="/" className={buttonClasses({ size: 'lg' })}>
            {t('nav.backHome')}
          </Link>
        }
      />
    </PageFrame>
  );
}
