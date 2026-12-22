// The lists of Oku (v0.5 İP1; ADR 0092): "Seviyene uygun", then what the page puts between
// (today's story), "Metinlerim" (delete with "Geri al") and the whole graded library, closed
// until asked for (GradedLibraryList). A library text the user started is listed once, in
// Metinlerim, with its progress (decision 0054). One opened but not started yet stays in the
// library list (decision 0089).
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { deleteText, listTexts, logError, restoreText } from '@/data';
import { readerPath, readingProgress, type ReaderText } from '@/domain/texts';
import { openAddSheet } from '@/features/add/addSheetStore';
import { GradedLibraryList } from '@/features/library/GradedLibraryList';
import { Button, DropdownMenu, IconButton, ListGroup, Skeleton, toast } from '@/ui';
import { useTextKindLabel } from './kindLabel';
import { progressLabel } from './progressLabel';

/** Metinlerim shows this many texts first; the rest are one tap away. */
const SHORT = 4;

/** `hold`: `children` is still being read; the lists wait for it, so none jumps. */
export function ReadingTab({ children, hold }: { children?: ReactNode; hold?: boolean } = {}) {
  return (
    <div className="flex flex-col gap-9">
      <GradedLibraryList
        hideOwn
        hold={hold}
        between={
          <>
            {children}
            <MyTexts />
          </>
        }
      />
    </div>
  );
}

function MyTexts() {
  const { t } = useTranslation();
  const kindLabel = useTextKindLabel();
  // A library text opened but not started yet stays in the library list below, not here
  // (decision 0089): a mistaken tap does not move it.
  const texts = useLiveQuery(
    async () =>
      (await listTexts()).filter(
        (x) => x.kind !== 'graded' || readingProgress(x).state !== 'unread',
      ),
    [],
  );

  // Deleting is reversible: done at once, with "Geri al" (docs/design.md §4.19).
  const remove = async (text: ReaderText) => {
    try {
      const gone = await deleteText(text.id);
      toast.undo({
        title: t('reader.list.deleted', { title: text.title }),
        undoLabel: t('ui.undo'),
        onUndo: () =>
          void restoreText(text.id, gone.deleted_at ?? 0).catch(
            (e: unknown) => void logError(e, 'reader.restore'),
          ),
      });
    } catch (e) {
      void logError(e, 'reader.delete');
      toast({ title: t('reader.list.deleteFailed'), tone: 'danger' });
    }
  };

  const [all, setAll] = useState(false);
  const shown = all ? texts : texts?.slice(0, SHORT);

  return (
    <section aria-labelledby="my-texts">
      <div className="flex min-h-11 items-center justify-between gap-3 px-2">
        <h2 id="my-texts" className="text-body font-semibold text-fg">
          {t('reader.list.title')}
        </h2>
        {texts && texts.length > 0 && (
          <Button variant="ghost" size="sm" className="-mr-3" onClick={() => openAddSheet('text')}>
            {t('reader.list.add')}
          </Button>
        )}
      </div>
      {shown === undefined || texts === undefined ? (
        <Skeleton lines={3} />
      ) : texts.length === 0 ? (
        <div className="flex flex-col items-start gap-1 px-2">
          <p className="text-body text-fg">{t('reader.list.emptyTitle')}</p>
          <p className="max-w-prose text-ui text-fg-muted">{t('reader.list.empty')}</p>
          <Button variant="secondary" className="mt-3" onClick={() => openAddSheet('text')}>
            {t('reader.list.add')}
          </Button>
        </div>
      ) : (
        <>
          <ListGroup plain data-testid="my-texts">
            {shown.map((text) => (
              <div key={text.id} className="flex items-center">
                <Link
                  to={readerPath(text.id)}
                  className="flex min-h-[4.625rem] min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-sm px-2 py-3 transition-colors duration-(--duration-micro) hover:bg-hover focus-visible:outline-offset-[-2px]"
                >
                  <span
                    lang="en"
                    className="line-clamp-2 font-serif text-word font-normal text-ink [overflow-wrap:anywhere]"
                  >
                    {text.title}
                  </span>
                  <span className="text-ui text-fg-muted">
                    {kindLabel(text)} · {progressLabel(t, text)}
                  </span>
                </Link>
                <DropdownMenu
                  label={t('reader.list.actions', { title: text.title })}
                  trigger={
                    <IconButton
                      icon="more"
                      label={t('reader.list.actions', { title: text.title })}
                      tooltip={false}
                      className="-mr-2"
                    />
                  }
                  items={[
                    { label: t('common.delete'), danger: true, onSelect: () => void remove(text) },
                  ]}
                />
              </div>
            ))}
          </ListGroup>
          {texts.length > shown.length && (
            <Button variant="ghost" size="sm" className="mt-1 -ml-2" onClick={() => setAll(true)}>
              {t('reader.list.showAll', { count: texts.length })}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
