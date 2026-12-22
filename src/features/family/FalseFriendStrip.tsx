import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { clearPairNoteFeedback, getFoundFalseFriends, logError, setPairNoteFeedback } from '@/data';
import { normalizeTerm } from '@/domain/normalize';
import { falseFriendOfRow, falseFriendsFor, mergeFalseFriends, type FalseFriendNote } from '@/domain/pairNotes';
import { cn, toast } from '@/ui';
import { useFalseFriendIndex, useHiddenPairNotes } from './hooks';

/**
 * The false-friend warnings for a term ("actually ≠ aktüel"), one strip each: an alert icon
 * and a label (never colour alone), what each word means, and "Gizle" / "Hatalı". The
 * hand-written list first, then the ones the extraction model found (extract-v5).
 */
export function FalseFriendStrips({ term, className }: { term: string; className?: string }) {
  const index = useFalseFriendIndex();
  const norm = normalizeTerm(term);
  const found = useLiveQuery(() => getFoundFalseFriends(norm), [norm]);
  const all = index
    ? mergeFalseFriends(
        falseFriendsFor(term, index),
        (found ?? []).map((r) => falseFriendOfRow(r, term)).filter((n): n is FalseFriendNote => n !== null),
      )
    : [];
  const hidden = useHiddenPairNotes(all.map((n) => n.key));
  if (!index || !hidden) return null;
  const notes = all.filter((n) => !hidden.has(n.key));
  if (!notes.length) return null;
  return (
    <div className={cn('flex w-full max-w-md flex-col gap-2', className)}>
      {notes.map((n) => (
        <FalseFriendStrip key={n.key} note={n} />
      ))}
    </div>
  );
}

function FalseFriendStrip({ note }: { note: FalseFriendNote }) {
  const { t } = useTranslation();
  const c = note.content;
  const act = (verdict: 'dismissed' | 'reported') => (e: React.MouseEvent) => {
    // The strip sits on the review card: a click must not reach the card.
    e.stopPropagation();
    setPairNoteFeedback(note.key, verdict).then(
      () =>
        toast({
          title: t(verdict === 'dismissed' ? 'family.falseFriend.hidden' : 'family.falseFriend.reported'),
          ...(verdict === 'reported' ? { description: t('family.falseFriend.reportedBody') } : {}),
          tone: 'neutral',
          action: {
            label: t('common.undo'),
            onClick: () => void clearPairNoteFeedback(note.key),
          },
        }),
      (err: unknown) => void logError(err, 'FalseFriendStrip.feedback'),
    );
  };
  return (
    <section
      aria-label={t('family.falseFriend.label')}
      data-testid="false-friend"
      className="rounded-card bg-surface px-5 pt-4 pb-2 text-left text-ui"
    >
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-fg-muted">
            <strong className="font-semibold text-fg">{t('family.falseFriend.label')}</strong>
            <span aria-hidden="true"> · </span>
            <span>
              {t(c.strength === 'full' ? 'family.falseFriend.full' : 'family.falseFriend.partial')}
            </span>
          </p>
          <p className="text-fg">
            <span lang="en" className="font-serif text-lead text-ink">
              {note.term}
            </span>{' '}
            = {c.en_meaning_tr}
          </p>
          <p className="text-fg">
            <span lang="tr" className="font-serif text-lead text-ink">
              {c.tr_word}
            </span>{' '}
            = {c.tr_meaning_tr}
            {c.tr_meaning_en && (
              <span className="text-fg-muted">
                {' '}
                ({t('family.falseFriend.trEn', { en: c.tr_meaning_en })})
              </span>
            )}
          </p>
          {c.note_tr && <p className="text-meta text-fg-muted">{c.note_tr}</p>}
        </div>
      <div className="mt-1 -ml-3 flex flex-wrap gap-1">
        <button
          type="button"
          onClick={act('dismissed')}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-ui text-fg-muted hover:bg-hover hover:text-fg"
        >
          {t('family.falseFriend.hide')}
        </button>
        <button
          type="button"
          onClick={act('reported')}
          aria-label={t('family.falseFriend.reportLabel')}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-ui text-fg-muted hover:bg-hover hover:text-fg"
        >
          {t('family.falseFriend.report')}
        </button>
      </div>
    </section>
  );
}
