// The word card of the Ekle sheet (decision 0092, sample "Ekle"): the word, its meaning, one
// example and "Kartlarıma ekle". A word this device knows shows by itself while typing; anything
// else is looked up only when asked ("Anlamını bul"), so half-typed words never reach the AI.
// The order stays: the user's card → Kelime Bankası → the lexicon cache → ai-enrich.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { countWords, MAX_TERM_WORDS } from '@/domain/addInput';
import type { QuickSense } from '@/data/quick';
import { posLabel } from '@/features/cards/labels';
import { useTermLookup } from '@/features/quick/useTermLookup';
import { Button, buttonClasses, cn, Icon, Skeleton } from '@/ui';
import { quickAddHref } from './addSheetStore';
import { SignInNeeded } from './SignInNeeded';

/** Meanings shown at once; the rest behind "N anlam daha". */
const FEW_SENSES = 3;

export function WordCard({
  term,
  asked,
  onAsk,
  onAgain,
  onNavigate,
  onReadAsText,
}: {
  /** The settled input; '' while the user is still typing. */
  term: string;
  /** "Anlamını bul" was pressed for this word: the download and the AI may be used. */
  asked: boolean;
  onAsk: () => void;
  onAgain: () => void;
  onNavigate: () => void;
  /** A phrase nothing knows may have been a short text after all. */
  onReadAsText: () => void;
}) {
  const { t } = useTranslation();
  const { preview, lookup, picked, toggle, add, saving, saved, addError } = useTermLookup(term, {
    ask: asked,
  });
  const senses = preview?.senses ?? [];
  const mine = preview?.mine ?? [];
  const known = senses.length > 0 || mine.length > 0;
  const againRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (saved) againRef.current?.focus();
  }, [saved]);

  if (!asked && !known)
    return (
      <Button size="lg" fullWidth onClick={onAsk}>
        {t('addSheet.word.submit')}
      </Button>
    );

  if (saved)
    return (
      <Panel testId="add-word-saved" status>
        <p className="flex items-start gap-2.5 text-lead text-fg">
          <Icon
            name={saved.added === 0 ? 'info' : 'check'}
            size={20}
            className="mt-0.5 shrink-0 text-accent-text"
          />
          <span className="min-w-0 break-words">
            {t(saved.added === 0 ? 'quick.nothingNew' : 'quick.saved', { term: saved.term })}
          </span>
        </p>
        <Button ref={againRef} size="lg" fullWidth variant="tonal" onClick={onAgain}>
          {t('addSheet.word.another')}
        </Button>
      </Panel>
    );

  const shown = preview?.term ?? term;
  const loading = preview === undefined || (!known && lookup === 'searching');
  const fresh = senses.filter((s) => !s.owned);
  // The full form opens with what was found: the picked meanings, else the first new one
  // (review 2026-11-26 #7).
  const chosen = senses.filter((s) => picked.has(s.key));
  const manualHref = quickAddHref(shown, chosen.length ? chosen : fresh.slice(0, 1));
  const manual = (label: string, variant: 'primary' | 'ghost') => (
    <Link
      to={manualHref}
      onClick={onNavigate}
      data-testid="add-word-manual"
      className={buttonClasses(
        variant === 'primary'
          ? { size: 'lg', fullWidth: true }
          : { variant, className: 'self-center' },
      )}
    >
      {label}
    </Link>
  );

  const facts = [
    preview?.ipa ? `/${preview.ipa.replace(/^\/|\/$/g, '')}/` : null,
    preview?.cefr ?? null,
  ].filter(Boolean);
  const heading = (
    <div className="flex flex-col gap-0.5">
      <p lang="en" className="font-serif text-sheet break-words text-ink">
        {shown}
      </p>
      {facts.length > 0 && (
        <p lang="en" className="text-meta text-fg-muted">
          {facts.join(' · ')}
        </p>
      )}
    </div>
  );

  if (loading)
    return (
      <Panel>
        {heading}
        <div aria-busy="true" className="flex flex-col gap-3">
          <p role="status" className="sr-only">
            {t('quick.searching')}
          </p>
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-5 w-4/5" />
        </div>
      </Panel>
    );

  if (!known && lookup === 'signin')
    return (
      <Panel>
        {heading}
        {/* A guest gets the Google button right here, not only a sentence (B4). */}
        <SignInNeeded plain title={t('addSheet.word.signIn')} testId="add-word-signin">
          {manual(t('addSheet.word.manual'), 'ghost')}
        </SignInNeeded>
      </Panel>
    );

  if (!known) {
    const failed = lookup === 'failed';
    return (
      <Panel>
        {heading}
        <p role={failed ? 'alert' : 'status'} className="text-ui text-fg-muted">
          {lookup === 'turkish'
            ? t('quick.turkish', { term })
            : t(
                lookup === 'offline'
                  ? 'addSheet.word.offline'
                  : failed
                    ? 'quick.failed'
                    : 'addSheet.word.notFound',
              )}
        </p>
        {manual(t('addSheet.word.manual'), 'primary')}
        {countWords(term) >= MAX_TERM_WORDS && (
          <Button variant="ghost" className="self-center" onClick={onReadAsText}>
            {t('addSheet.text.asText')}
          </Button>
        )}
      </Panel>
    );
  }

  return (
    <Panel>
      {heading}
      {mine.length > 0 && (
        <div data-testid="quick-mine" className="flex flex-col gap-1">
          <p className="text-title font-semibold break-words text-fg">
            {mine.map((m) => m.meaning_tr).join(', ')}
          </p>
          <p className="flex items-center gap-1.5 text-ui text-fg-muted">
            <Icon name="check" size={16} className="shrink-0 text-accent-text" />
            {t('quick.owned.carded')}
          </p>
        </div>
      )}
      {mine.length === 0 && preview?.owned === 'known' && (
        <p className="text-ui text-fg-muted">{t('quick.owned.known')}</p>
      )}
      {fresh.length > 0 && (
        <>
          {fresh.length === 1 && mine.length === 0 ? (
            <OneSense sense={fresh[0]!} />
          ) : (
            <Senses
              senses={fresh}
              title={mine.length > 0 ? t('addSheet.word.newSenses') : t('quick.pickHint')}
              picked={picked}
              onToggle={toggle}
            />
          )}
          {addError && (
            <p role="alert" className="text-meta text-danger-text">
              {addError}
            </p>
          )}
          <Button
            size="lg"
            fullWidth
            loading={saving}
            disabled={!picked.size}
            onClick={() => void add()}
            data-testid="add-word-save"
          >
            {t('addSheet.word.add')}
          </Button>
        </>
      )}
      <div className="-mt-1 -mb-2 flex flex-col">{manual(t('addSheet.word.edit'), 'ghost')}</div>
    </Panel>
  );
}

/** The one pale field under the input. */
export function Panel({
  children,
  testId = 'add-word-result',
  status,
}: {
  children: ReactNode;
  testId?: string;
  status?: boolean;
}) {
  return (
    <div
      data-testid={testId}
      role={status ? 'status' : undefined}
      className="flex flex-col gap-4 rounded-2xl bg-surface p-5 sm:p-6"
    >
      {children}
    </div>
  );
}

function OneSense({ sense }: { sense: QuickSense }) {
  return (
    <div className="flex flex-col gap-3" data-testid="quick-sense">
      <p className="text-title font-semibold break-words text-fg">{sense.meaning_tr}</p>
      {sense.example_en && (
        <p lang="en" className="font-serif text-lead text-fg-muted italic">
          {sense.example_en}
        </p>
      )}
    </div>
  );
}

/** Several meanings: tap the ones the card should have; the first is on already. */
function Senses({
  senses,
  title,
  picked,
  onToggle,
}: {
  senses: readonly QuickSense[];
  title: string;
  picked: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? senses : senses.slice(0, FEW_SENSES);
  const more = senses.length - shown.length;
  return (
    <section aria-label={t('quick.meanings')} className="flex flex-col gap-1">
      <p className="text-meta text-fg-muted">{title}</p>
      <ul className="-mx-2 flex flex-col">
        {shown.map((s) => {
          const on = picked.has(s.key);
          return (
            <li key={s.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onToggle(s.key)}
                data-testid="quick-sense"
                className="flex min-h-12 w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-(--duration-micro) hover:bg-hover"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    className={cn('text-lead break-words', on ? 'font-semibold text-fg' : 'text-fg-muted')}
                  >
                    {s.meaning_tr}
                  </span>
                  {on && s.example_en ? (
                    <span lang="en" className="font-serif text-body text-fg-muted italic">
                      {s.example_en}
                    </span>
                  ) : (
                    s.pos && <span className="text-meta text-fg-muted">{posLabel(t, s.pos)}</span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full',
                    on ? 'bg-accent text-accent-fg' : 'border-2 border-border-strong/60',
                  )}
                >
                  {on && <Icon name="check" size={16} strokeWidth={2.4} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <Button size="sm" variant="ghost" className="-ml-3 self-start" onClick={() => setAll(true)}>
          {t('addSheet.word.moreSenses', { count: more })}
        </Button>
      )}
    </section>
  );
}
