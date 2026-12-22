// The quick sheet (v0.5 İP4, docs/decisions/0046-quick-capture.md): the only thing on screen
// when "Engapp" is tapped in another app's selection menu. On Android the calling app stays
// visible behind the scrim; on the web it sits on the plain canvas. Presentational: QuickPage
// supplies the data and the actions.
import * as RadixDialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import type { QuickAddResult, QuickMine, QuickPreview, QuickSense } from '@/data/quick';
import { posLabel } from '@/features/cards/labels';
import { SignInNeeded } from '@/features/add/SignInNeeded';
import { ChoiceButton, Notice } from '@/features/add/ui';
import { Button, cn, Eyebrow, Icon, IconButton, Skeleton } from '@/ui';
import type { QuickRoute } from './route';

export type LookupState =
  | 'idle'
  | 'searching'
  | 'offline'
  | 'signin'
  | 'notfound'
  | 'failed'
  /** Nothing knows the word and it looks Turkish: the field wants the English word (#9). */
  | 'turkish';

export interface QuickSheetProps {
  /** null: the selection has not arrived yet (Android cold start). */
  route: QuickRoute | null;
  /** The spelling the user selected (term routes). */
  selected?: string;
  /** undefined while the device lookup runs. */
  preview?: QuickPreview;
  lookup?: LookupState;
  picked?: ReadonlySet<string>;
  onToggleSense?: (key: string) => void;
  onAdd?: () => void;
  saving?: boolean;
  saved?: QuickAddResult | null;
  canSpeak?: boolean;
  onSpeak?: () => void;
  onWriteOwn?: () => void;
  onOpenReader?: () => void;
  onExtract?: () => void;
  /** "Kelimeleri çıkar" needs an account the user does not have: said before the tap (#13). */
  extractNeedsSignIn?: boolean;
  onOpenLink?: () => void;
  /** Which hand-over is under way (its button shows a spinner). */
  busy?: 'reader' | 'extract' | 'link' | 'write' | null;
  error?: string | null;
  onClose: () => void;
}

export function QuickSheet(props: QuickSheetProps) {
  const { t } = useTranslation();
  const { route, onClose } = props;
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay
          data-testid="quick-scrim"
          className="fixed inset-0 z-40 bg-scrim data-[state=open]:animate-fade-in"
        />
        <RadixDialog.Content
          data-testid="quick-sheet"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col',
            'rounded-t-sheet bg-surface-raised text-fg shadow-overlay',
            'pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:animate-sheet-in',
            'focus-visible:outline-none',
          )}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 mb-1 h-1 w-10 shrink-0 rounded-full bg-border-strong/40"
          />
          <div className="flex items-center justify-between gap-3 px-6 pt-1">
            <Eyebrow as="span">Engapp</Eyebrow>
            <RadixDialog.Close asChild>
              <IconButton icon="x" label={t('quick.close')} tooltip={false} className="-mr-2" />
            </RadixDialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto px-4 pt-1 pb-1">
            {route === null ? (
              <Waiting />
            ) : route.kind === 'term' ? (
              <TermBody {...props} term={route.term} />
            ) : route.kind === 'text' ? (
              <TextBody {...props} text={route.text} words={route.words} />
            ) : route.kind === 'link' ? (
              <LinkBody {...props} url={route.url} />
            ) : (
              <Empty />
            )}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

function Waiting() {
  const { t } = useTranslation();
  return (
    <div aria-busy="true" className="flex flex-col gap-3 px-2 pt-2 pb-4">
      <RadixDialog.Title className="sr-only">{t('quick.title')}</RadixDialog.Title>
      <p role="status" className="sr-only">
        {t('quick.waiting')}
      </p>
      <Skeleton className="h-8 w-2/5" />
      <Skeleton lines={2} />
    </div>
  );
}

function Empty() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1.5 px-2 pt-2 pb-4">
      <RadixDialog.Title className="font-serif text-sheet font-normal text-ink">
        {t('quick.emptyTitle')}
      </RadixDialog.Title>
      <p className="text-body text-fg-muted">{t('quick.emptyBody')}</p>
    </div>
  );
}

function TermBody({
  term,
  preview,
  lookup = 'idle',
  picked,
  onToggleSense,
  onAdd,
  saving,
  saved,
  canSpeak,
  onSpeak,
  onWriteOwn,
  busy,
  error,
}: QuickSheetProps & { term: string }) {
  const { t } = useTranslation();
  const shown = preview?.term ?? term;
  const differs = preview?.matched && preview.term.toLowerCase() !== term.toLowerCase();

  if (saved) {
    const nothing = saved.added === 0;
    return (
      <div role="status" data-testid="quick-saved" className="flex flex-col gap-1 px-2 pt-1 pb-5">
        <RadixDialog.Title className="font-serif text-sheet font-normal wrap-anywhere text-ink">
          {nothing
            ? t('quick.nothingNew', { term: saved.term })
            : t('quick.saved', { term: saved.term })}
        </RadixDialog.Title>
        {!nothing && (
          <p className="text-body text-fg-muted">{t('quick.savedCards', { count: saved.cards })}</p>
        )}
      </div>
    );
  }

  const senses = preview?.senses ?? [];
  const mine = preview?.mine ?? [];
  const loading = preview === undefined || (senses.length === 0 && lookup === 'searching');

  return (
    <div className="flex flex-col gap-4 pt-1 pb-1">
      <div className="flex items-start gap-4 px-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start gap-3">
            <RadixDialog.Title
              lang="en"
              data-testid="quick-term"
              className="min-w-0 flex-1 font-serif text-page font-normal wrap-anywhere text-ink"
            >
              {shown}
            </RadixDialog.Title>
            {canSpeak && onSpeak && (
              <IconButton
                icon="speaker"
                label={t('quick.listen', { term: shown })}
                tooltip={false}
                onClick={onSpeak}
                variant="secondary"
                className="shrink-0"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ui text-fg-muted">
            {preview?.ipa && (
              <span lang="en" className="font-serif">
                /{preview.ipa.replace(/^\/|\/$/g, '')}/
              </span>
            )}
            {preview?.cefr && <span>{preview.cefr}</span>}
            {differs && <span lang="en">{t('quick.selected', { selected: term })}</span>}
            {preview?.owned && <span>{t(`quick.owned.${preview.owned}`)}</span>}
          </div>
        </div>
      </div>

      {mine.length > 0 && <MineMeanings mine={mine} />}

      {loading ? (
        <div aria-busy="true" className="flex flex-col gap-2.5">
          {lookup === 'searching' && (
            <p role="status" className="sr-only">
              {t('quick.searching')}
            </p>
          )}
          <Skeleton className="h-14 w-full rounded-inner" />
          <Skeleton className="h-14 w-full rounded-inner" />
        </div>
      ) : senses.length > 0 ? (
        <SenseChoices senses={senses} picked={picked} onToggle={onToggleSense} />
      ) : mine.length > 0 ? null : lookup === 'signin' ? (
        // A guest gets the Google button right here, not only a sentence (B4).
        <SignInNeeded title={t('quick.signIn')} testId="quick-signin" />
      ) : (
        <Notice tone={lookup === 'failed' ? 'danger' : 'muted'}>
          {lookup === 'turkish'
            ? t('quick.turkish', { term })
            : t(
                lookup === 'offline'
                  ? 'quick.offline'
                  : lookup === 'failed'
                    ? 'quick.failed'
                    : 'quick.notFound',
              )}
        </Notice>
      )}

      {error && <Notice tone="danger">{error}</Notice>}

      {senses.length > 0 ? (
        <Button
          size="lg"
          wrap
          fullWidth
          variant={senses.every((s) => s.owned) ? 'secondary' : 'primary'}
          loading={saving}
          disabled={loading || !picked?.size}
          onClick={onAdd}
          data-testid="quick-add"
        >
          {senses.every((s) => s.owned) ? t('quick.allOwned') : t('quick.add')}
        </Button>
      ) : (
        !loading &&
        mine.length === 0 &&
        onWriteOwn && (
          <Button
            size="lg"
            wrap
            variant="secondary"
            fullWidth
            loading={busy === 'write'}
            onClick={onWriteOwn}
          >
            {t('quick.writeOwn')}
          </Button>
        )
      )}
    </div>
  );
}

/** The meanings on the user's own card (v0.5.1): a carded word always shows what it means. */
export function MineMeanings({ mine }: { mine: readonly QuickMine[] }) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('quick.mine')}
      className="flex flex-col gap-1 rounded-inner bg-surface px-5 py-4"
      data-testid="quick-mine"
    >
      <span className="text-ui text-fg-muted">{t('quick.mine')}</span>
      <ul className="flex flex-col gap-0.5">
        {mine.map((m, i) => (
          <li key={i} className="text-lead font-semibold text-fg">
            {m.meaning_tr}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The meanings to put on the card, each a toggle; the first is on by default. */
export function SenseChoices({
  senses,
  picked,
  onToggle,
}: {
  senses: readonly QuickSense[];
  picked?: ReadonlySet<string>;
  onToggle?: (key: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('quick.meanings')} className="flex flex-col gap-2">
      {senses.length > 1 && <p className="px-2 text-ui text-fg-muted">{t('quick.pickHint')}</p>}
      <ul className="flex flex-col gap-2">
        {senses.map((s) => {
          const on = picked?.has(s.key) ?? false;
          return (
            <li key={s.key}>
              <button
                type="button"
                aria-pressed={on}
                // A meaning already on a card is shown but cannot be picked again (ekle.md #8).
                disabled={s.owned}
                onClick={() => onToggle?.(s.key)}
                data-testid="quick-sense"
                data-owned={s.owned ? 'true' : undefined}
                className={cn(
                  'flex min-h-14 w-full items-start gap-3 rounded-inner px-5 py-3.5 text-left',
                  'transition-colors duration-(--duration-micro)',
                  s.owned
                    ? 'cursor-default'
                    : on
                      ? 'bg-accent-soft'
                      : 'bg-field hover:bg-field-hover',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
                    on ? 'bg-accent text-accent-fg' : !s.owned && 'border border-border-strong',
                  )}
                >
                  {on && <Icon name="check" size={14} strokeWidth={2.4} />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-lead font-semibold text-fg">{s.meaning_tr}</span>
                    {s.owned && (
                      <span className="text-meta text-fg-muted">{t('quick.ownedSense')}</span>
                    )}
                  </span>
                  {(s.pos || s.gloss_en) && (
                    <span className="text-meta text-fg-muted">
                      {s.pos && posLabel(t, s.pos)}
                      {s.pos && s.gloss_en && ' · '}
                      {s.gloss_en && <span lang="en">{s.gloss_en}</span>}
                    </span>
                  )}
                  {s.example_en && (
                    <span lang="en" className="font-serif text-ui text-fg-muted">
                      {s.example_en}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TextBody({
  text,
  words,
  onOpenReader,
  onExtract,
  extractNeedsSignIn,
  busy,
  error,
}: QuickSheetProps & { text: string; words: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 pt-1 pb-1">
      <div className="flex flex-col gap-1 px-2">
        <RadixDialog.Title className="font-serif text-sheet font-normal text-ink">
          {t('quick.textTitle')}
        </RadixDialog.Title>
        <span className="text-ui text-fg-muted">{t('quick.textWords', { count: words })}</span>
      </div>
      <blockquote
        lang="en"
        data-testid="quick-text"
        className="mx-2 line-clamp-5 font-serif text-lead wrap-anywhere whitespace-pre-line text-fg"
      >
        {text}
      </blockquote>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-col gap-4">
        <ChoiceButton
          primary
          title={t('quick.openReader')}
          hint={t('quick.openReaderHint')}
          loading={busy === 'reader'}
          disabled={!!busy}
          onClick={onOpenReader}
          testId="quick-reader"
        />
        <ChoiceButton
          title={t('quick.extract')}
          hint={extractNeedsSignIn ? t('capture.extractSignIn') : t('quick.extractHint')}
          loading={busy === 'extract'}
          disabled={!!busy}
          onClick={onExtract}
          testId="quick-extract"
        />
      </div>
    </div>
  );
}

function LinkBody({ url, onOpenLink, busy, error }: QuickSheetProps & { url: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 pt-1 pb-1">
      <RadixDialog.Title className="px-2 font-serif text-sheet font-normal text-ink">
        {t('quick.linkTitle')}
      </RadixDialog.Title>
      <p className="px-2 text-ui break-all text-fg-muted" data-testid="quick-url">
        {url}
      </p>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button size="lg" wrap fullWidth loading={busy === 'link'} onClick={onOpenLink}>
        {t('quick.openLink')}
      </Button>
    </div>
  );
}
