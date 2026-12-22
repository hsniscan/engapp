// Stats, "Zorlandıklarım" (v0.3 İP6): the cards forgotten at least 6 times, each with the
// "Başka yoldan bak" sheet, a practice round of them and the "Zorlandıklarım" practice source;
// below, pairs of the user's words worth a contrast card.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getConfusables, getHardPracticeCount, listLeechCards } from '@/data';
import type { ConfusablePair } from '@/domain/confusables';
import { LEECH_LAPSES } from '@/domain/leech';
import type { Id } from '@/domain/types';
import { cardTypeLabel } from '@/features/cards/labels';
import { MAX_LIST_NOTES, practiceHref } from '@/features/extra/links';
import { KeySection } from '@/features/stats/KeySection';
import { buttonClasses, Dialog } from '@/ui';
import { ContrastEditor } from './ContrastEditor';
import { useFamilyOf } from './hooks';
import { LeechSheet, PairList } from './LeechSheet';

const SHOWN = 10;

export function LeechStatsSection() {
  const { t } = useTranslation();
  const items = useLiveQuery(() => listLeechCards(), []);
  // No "practise all" link when the practice would have nothing to ask (v0.5.1).
  const hard = useLiveQuery(() => getHardPracticeCount(Date.now()), []);
  const familyOf = useFamilyOf();
  const pairs = useLiveQuery(
    () => getConfusables({ limit: 5, familyOf }).then((v) => v.pairs),
    [familyOf],
  );
  const [sheet, setSheet] = useState<Id | null>(null);
  const [contrast, setContrast] = useState<ConfusablePair | null>(null);
  if (!items) return null;

  const notes = [...new Set(items.map((i) => i.note_id))].slice(0, MAX_LIST_NOTES);
  return (
    <KeySection
      id="leech-title"
      testId="leech-stats"
      title={t('leech.stats.title')}
      value={items.length ? items.length : undefined}
      unit={t('leech.stats.unit')}
      note={
        items.length
          ? t('leech.stats.lead', { count: LEECH_LAPSES })
          : t('leech.stats.empty', { count: LEECH_LAPSES })
      }
    >
      {items.length > 0 && (
        <ul className="divide-y divide-border">
          {items.slice(0, SHOWN).map((i) => (
            <li key={i.card_id}>
              <button
                type="button"
                onClick={() => setSheet(i.card_id)}
                className="flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-left hover:bg-hover"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span lang="en" className="wrap-break-word font-serif text-word text-ink">
                    {i.term}
                  </span>
                  <span className="truncate text-meta text-fg-muted">
                    {[i.meaning, cardTypeLabel(t, i.card_type)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="tabular text-meta text-fg-muted">
                  {t('leech.stats.lapses', { count: i.lapses })}
                </span>
              </button>
            </li>
          ))}
          {items.length > SHOWN && (
            <li className="py-3 text-meta text-fg-muted">
              {t('leech.stats.more', { count: items.length - SHOWN })}
            </li>
          )}
        </ul>
      )}
      {(notes.length > 0 || !!hard) && (<div className="flex flex-wrap gap-2">
        {notes.length > 0 && (
          <Link
            to={practiceHref({ source: 'list', size: 10, tag: null, notes })}
            className={buttonClasses({ variant: 'secondary' })}
          >
            {t('leech.stats.practice')}
          </Link>
        )}
        {!!hard && (
          <Link
            to={practiceHref({ source: 'hard', size: 10, tag: null })}
            className={buttonClasses({
              variant: notes.length ? 'ghost' : 'secondary',
              size: 'md',
              wrap: true,
            })}
          >
            {t('leech.stats.allHard')}
          </Link>
        )}
      </div>)}

      {pairs && pairs.length > 0 && (
        <div className="mt-5 flex flex-col gap-1">
          <h3 className="text-body font-semibold text-fg">{t('leech.stats.pairsTitle')}</h3>
          <p className="text-ui text-fg-muted">{t('leech.stats.pairsLead')}</p>
          <PairList pairs={pairs} onContrast={setContrast} />
        </div>
      )}

      <LeechSheet cardId={sheet} onOpenChange={(o) => !o && setSheet(null)} />
      <ContrastDialog pair={contrast} onOpenChange={(o) => !o && setContrast(null)} />
    </KeySection>
  );
}

/** The contrast editor in its own dialog (Stats). */
export function ContrastDialog({
  pair,
  onOpenChange,
}: {
  pair: Pick<ConfusablePair, 'a' | 'b'> | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={pair !== null}
      onOpenChange={onOpenChange}
      title={t('leech.contrast.title')}
      description={
        pair ? t('leech.contrast.description', { a: pair.a.term, b: pair.b.term }) : null
      }
    >
      {pair && <ContrastEditor pair={pair} onAdded={() => onOpenChange(false)} />}
    </Dialog>
  );
}
