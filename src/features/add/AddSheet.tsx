// "Ekle": the sheet behind the (+) (decision 0092, sample "Ekle"). One field takes everything:
//
//   a word or phrase   its card preview appears under the field (WordCard.tsx)
//   a text             "Metni aç" → Metin ekle, with the text already in the box
//   words + meanings   "Listeyi aç" → Kelime listesi, with the lines already in the box
//   a link             "Bağlantıyı aç" → the article page, which starts at once
//
// domain/addInput.ts decides which. Below: the other sources of a text as pale pills, and the
// rest (the full form, ready decks, writing a text, the imports) behind "Diğer yollar".
import * as RadixDialog from '@radix-ui/react-dialog';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { db } from '@/data';
import { classifyAddInput } from '@/domain/addInput';
import { useAuth } from '@/features/auth/session';
import { READY_DECKS_HREF } from '@/features/decks/deckUi';
import { useOnline } from '@/lib/online';
import { Button, cn, Icon, IconButton } from '@/ui';
import {
  LIST_HREF,
  PASTE_HREF,
  pastedTextState,
  setAddSheetOpen,
  useAddSheetState,
  type AddSheetSection,
} from './addSheetStore';
import { useKeyboardInset } from './useKeyboardInset';
import { Panel, WordCard } from './WordCard';

/** A pause this long and the typed word is looked up on this device. */
const SETTLE_MS = 450;

export function AddSheet() {
  const { open, section } = useAddSheetState();
  return <AddSheetView open={open} section={section} onOpenChange={setAddSheetOpen} />;
}

export function AddSheetView({
  open,
  section = null,
  onOpenChange,
}: {
  open: boolean;
  section?: AddSheetSection | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const contentRef = useKeyboardInset();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The sheet opens from a store, not from a Radix trigger, so it remembers what had the focus
  // and gives it back when it is closed (Esc, ×, a tap outside). A way out to another page keeps
  // the focus out of it.
  const opener = useRef<Element | null>(null);
  const left = useRef(false);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <RadixDialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            opener.current = document.activeElement;
            left.current = false;
            // The keyboard comes up by itself only when the sheet was opened to type into it, or
            // where there is a real one; else a phone would show the field and nothing else.
            const typing =
              section === 'word' ||
              section === 'text' ||
              (section === null && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);
            (typing ? inputRef : titleRef).current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!left.current) focusOpener(opener.current);
          }}
          className={cn(
            'fixed z-50 flex flex-col overflow-y-auto overscroll-contain bg-surface-raised px-5 text-fg focus-visible:outline-none',
            'inset-x-0 bottom-(--keyboard,0px) max-h-[min(92dvh,calc(var(--visible-height,100dvh)-0.75rem))] rounded-t-4xl pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-sheet',
            'data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
            'sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[min(calc(100vw-2rem),32rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-4xl sm:px-7 sm:pb-7 sm:shadow-overlay',
            'sm:data-[state=closed]:animate-pop-out sm:data-[state=open]:animate-pop-in',
          )}
        >
          <div className="sticky top-0 z-10 -mx-1 flex shrink-0 items-center justify-between bg-surface-raised px-1 pt-5 pb-1 sm:pt-6">
            <RadixDialog.Title
              ref={titleRef}
              tabIndex={-1}
              className="pl-2 font-serif text-sheet font-normal text-ink outline-none"
            >
              {t('addSheet.title')}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <IconButton icon="x" label={t('common.close')} variant="secondary" tooltip={false} />
            </RadixDialog.Close>
          </div>
          <SheetBody section={section} inputRef={inputRef} onNavigate={() => {
              left.current = true;
              onOpenChange(false);
            }}
          />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** Back to what opened the sheet; if that is gone (a menu item, another page), to the (+). */
function focusOpener(el: Element | null) {
  if (el instanceof HTMLElement && el !== document.body && el.isConnected) return el.focus();
  for (const plus of document.querySelectorAll<HTMLElement>('[data-add-opener]'))
    if (plus.offsetParent !== null || plus.getClientRects().length > 0) return plus.focus();
}

function SheetBody({
  section,
  inputRef,
  onNavigate,
}: {
  section: AddSheetSection | null;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const input = useMemo(() => classifyAddInput(value), [value]);
  const typed = input.kind === 'word' ? input.term : '';

  // The word on screen: the typed one after a pause, or at once with Enter / "Anlamını bul".
  const [settled, setSettled] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(typed), SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [typed]);
  const ask = () => {
    setSettled(typed);
    setAsked(typed);
  };

  const openText = (text: string, href = PASTE_HREF) => {
    onNavigate();
    void navigate(href, { state: pastedTextState(text) });
  };
  const openLink = (url: string) => {
    onNavigate();
    void navigate(`/makale?url=${encodeURIComponent(url)}`);
  };
  const go = () => {
    if (input.kind === 'word') ask();
    else if (input.kind === 'link') openLink(input.url);
    else if (input.kind === 'empty') inputRef.current?.focus();
  };
  // Enter looks the word up (or opens the link); in a text or list it is a new line, as everywhere.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    if (input.kind === 'text' || input.kind === 'list') return;
    e.preventDefault();
    go();
  };

  return (
    <div className="flex flex-col pt-2" data-testid="add-sheet">
      <GrowingField inputRef={inputRef} value={value} onChange={setValue} onKeyDown={onKeyDown} />
      <div className="mt-3.5 empty:hidden">
        {typed ? (
          <WordCard
            term={settled === typed ? typed : ''}
            asked={asked === typed}
            onAsk={ask}
            onAgain={() => {
              setValue('');
              inputRef.current?.focus();
            }}
            onNavigate={onNavigate}
            onReadAsText={() => openText(value.trim())}
          />
        ) : input.kind === 'text' ? (
          <Panel testId="add-text-result">
            <p role="status" className="text-lead text-fg">
              {t('addSheet.text.found', { count: input.words })}
            </p>
            <Button
              size="lg"
              fullWidth
              onClick={() => openText(input.text)}
              data-testid="add-text-open"
            >
              {t('addSheet.text.open')}
            </Button>
          </Panel>
        ) : input.kind === 'list' ? (
          <Panel testId="add-list-result">
            <p role="status" className="text-lead text-fg">
              {t('addSheet.text.list', { count: input.count })}
            </p>
            <Button size="lg" fullWidth onClick={() => openText(input.text, LIST_HREF)}>
              {t('addSheet.text.openList')}
            </Button>
            {/* "Chapter 1 - The start" looks like a word and its meaning too. */}
            <Button variant="ghost" className="self-center" onClick={() => openText(input.text)}>
              {t('addSheet.text.asText')}
            </Button>
          </Panel>
        ) : input.kind === 'link' ? (
          <LinkPanel url={input.url} onOpen={() => openLink(input.url)} />
        ) : null}
      </div>

      <section aria-labelledby="add-sheet-text" className="mt-6 flex flex-col gap-2.5">
        <h3 id="add-sheet-text" className="px-2 text-ui text-fg-muted">
          {t('addSheet.text.title')}
        </h3>
        <ul className="flex flex-wrap gap-2">
          <Way to="/fotograf" label={t('addSheet.text.photo')} testId="add-way-photo" onNavigate={onNavigate} />
          <Way to="/add?tab=pdf" label={t('addSheet.text.pdf')} testId="add-way-pdf" onNavigate={onNavigate} />
          <Way to="/makale" label={t('addSheet.text.link')} testId="add-way-article" onNavigate={onNavigate} />
          <Way to="/altyazi" label={t('addSheet.text.file')} testId="add-way-subtitle" onNavigate={onNavigate} />
        </ul>
        <JobsLink onNavigate={onNavigate} />
      </section>
      <OtherWays
        startOpen={section === 'import' || section === 'compose'}
        onNavigate={onNavigate}
      />
    </div>
  );
}

/** One line for a word; grows with a pasted text, then scrolls inside. */
function GrowingField({
  inputRef,
  value,
  onChange,
  onKeyDown,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // The border is outside scrollHeight.
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [value, inputRef]);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="px-2 text-ui text-fg-muted">
        {t('addSheet.field')}
      </label>
      <textarea
        ref={inputRef}
        id={id}
        rows={1}
        lang="en"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        data-testid="add-word-input"
        className="block max-h-[min(13rem,28dvh)] min-h-15 w-full resize-none overflow-y-auto rounded-[30px] border-2 border-accent bg-surface-raised px-5.5 py-3.5 text-lead leading-7 text-fg outline-2 outline-offset-0 outline-transparent focus-visible:border-focus focus-visible:outline-focus/30"
      />
    </div>
  );
}

function LinkPanel({ url, onOpen }: { url: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const online = useOnline();
  // What stands between the link and its text is said before the tap.
  const note =
    auth.status === 'unavailable'
      ? t('article.unavailable')
      : !online
        ? t('addSheet.text.linkOffline')
        : auth.status === 'guest'
          ? t('addSheet.text.linkSignIn')
          : null;
  return (
    <Panel testId="add-link-result">
      <div role="status" className="flex flex-col gap-1">
        <p className="text-lead break-words text-fg">
          {new URL(url).hostname.replace(/^www\./, '')}
        </p>
        {note && <p className="text-ui text-fg-muted">{note}</p>}
      </div>
      <Button size="lg" fullWidth onClick={onOpen} data-testid="add-link-open">
        {t('addSheet.text.openLink')}
      </Button>
    </Panel>
  );
}

/** One way in, as a pale pill. */
function Way({
  to,
  label,
  testId,
  onNavigate,
}: {
  to: string;
  label: string;
  testId: string;
  onNavigate: () => void;
}) {
  return (
    <li className="flex flex-auto">
      <Link
        to={to}
        onClick={onNavigate}
        data-testid={testId}
        // Narrower than a button: the four sources share one line on a phone.
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-field px-2.5 py-2 text-center text-ui font-semibold text-fg transition-[background-color,transform] duration-(--duration-micro) hover:bg-field-hover motion-safe:active:scale-[0.98]"
      >
        {label}
      </Link>
    </li>
  );
}

/** Everything else, one tap away: the full form, ready decks, a written text, the imports. */
function OtherWays({ startOpen, onNavigate }: { startOpen: boolean; onNavigate: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  const ref = useRef<HTMLUListElement>(null);
  // Opened, the pills may be under the fold of a small phone.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => ref.current?.scrollIntoView?.({ block: 'nearest' }), 60);
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <section className="mt-3 flex flex-col gap-1" data-testid="add-sheet-other">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        data-testid="add-other-ways"
        className="flex min-h-11 w-fit items-center gap-1.5 rounded-full px-2 text-ui text-fg-muted hover:text-fg"
      >
        {t('addSheet.other.title')}
        <Icon
          name="chevron-down"
          size={16}
          className={cn('transition-transform duration-(--duration-micro)', open && 'rotate-180')}
        />
      </button>
      <ul ref={ref} id={id} hidden={!open} className={cn('flex-wrap gap-2', open && 'flex')}>
        <Way to="/add" label={t('addSheet.word.manual')} testId="add-way-word" onNavigate={onNavigate} />
        <Way to={READY_DECKS_HREF} label={t('addSheet.other.readyDecks')} testId="add-way-decks" onNavigate={onNavigate} />
        <Way to="/metin-olustur" label={t('addSheet.other.compose')} testId="add-way-compose" onNavigate={onNavigate} />
        <Way to="/import/anki" label={t('addSheet.other.anki')} testId="add-way-anki" onNavigate={onNavigate} />
        <Way to="/import/csv" label={t('addSheet.other.csv')} testId="add-way-csv" onNavigate={onNavigate} />
        <Way to="/settings/veri" label={t('addSheet.other.backup')} testId="add-way-backup" onNavigate={onNavigate} />
      </ul>
    </section>
  );
}

/** "2 kelime çıkarma sürüyor" → every extraction job in one place (B2). */
function JobsLink({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const open = useLiveQuery(
    () => db.import_jobs.where('status').anyOf('queued', 'processing', 'ready', 'failed').count(),
    [],
  );
  if (!open) return null;
  return (
    <Link
      to="/import"
      onClick={onNavigate}
      data-testid="add-jobs-link"
      className="flex min-h-11 w-fit items-center gap-1 rounded-full px-2 text-ui font-medium text-accent-text hover:underline"
    >
      {t('importer.jobs.link', { count: open })}
      <Icon name="chevron-right" size={16} />
    </Link>
  );
}
