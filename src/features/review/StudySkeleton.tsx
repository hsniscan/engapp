import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/ui';
import { CloseRow } from './CloseRow';

/** The question side before its card is in. */
export function CardPlaceholder() {
  return (
    <div
      aria-busy="true"
      className="flex min-h-[min(52dvh,26rem)] flex-1 flex-col gap-4 px-2 pt-[clamp(0.5rem,20vh_-_4rem,6.5rem)]"
    >
      <Skeleton className="h-14 w-52 max-w-full" />
      <Skeleton className="w-56" />
    </div>
  );
}

/** A session before its queue is read: the × is there from the start. */
export function StudySkeleton() {
  const { t } = useTranslation();
  return (
    <>
      <CloseRow />
      <div className="mx-auto flex w-full max-w-(--page-reading) flex-col px-4 sm:px-6">
        <h1 className="sr-only">{t('study.title')}</h1>
        <p className="sr-only" role="status">
          {t('common.loading')}
        </p>
        <CardPlaceholder />
      </div>
    </>
  );
}
