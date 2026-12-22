// The sheet a tapped word opens (v0.5 İP1, plan "dokununca önce tahmin et"; sample "Okuyucu",
// ADR 0092). A non-modal bottom sheet, so the text stays tappable behind it: the word, its
// meaning, the speaker, "Biliyorum" and "Kartlarıma ekle"; the sentence (with its Turkish for
// library texts), part of speech, other meanings and growing the selection are behind "Daha
// fazla". With "Hep tahmin ettir" on, every word asks for a guess first; off (the default) every
// word shows its meaning at the first tap (decisions 0054, 0089). Actions: "Kartlarıma ekle"
// (the sentence becomes the card's source sentence) and "Biliyorum" (leaves the marks, with an
// undo). Meanings come from this device first (the user's card, the text's own gloss, Kelime
// Bankası, the cached shared lexicon: offline and instant); only when none of these has the
// word and the device is online is ai-enrich asked, with the word alone, never the sentence.
// When no meaning is found, the user can type one here and keep reading (B13).
import { fetchWordBank } from '@/features/wordbank/fetcher';
import { useWordBankEpoch } from '@/features/wordbank/prefetch';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addNoteWithSenses,
  logError,
  lookupReaderWord,
  markManyKnown,
  type ReaderMeaning,
  type ReaderWordInfo,
  type TextGloss,
  unmarkKnownKeys,
} from '@/data';
import type { WordStage } from '@/domain/stages';
import type { Id } from '@/domain/types';
import { useAuth } from '@/features/auth/session';
import { locateTerm } from '@/features/cards/locateTerm';
import { lookupLexicon } from '@/features/import/lexicon';
import { playPronunciation, usePronunciationBusy } from '@/features/review/pronunciation';
import type { VoicePref } from '@/features/review/useSpeech';
import {
  Button,
  cn,
  DialogClose,
  Icon,
  IconButton,
  Sheet,
  TextField,
  toast,
} from '@/ui';
import { EncounterLine } from './EncounterLine';

export interface WordPick {
  /** As written in the text ("gave up"). */
  written: string;
  /** Dictionary form ("give up"). */
  lemma: string;
  /** The sentence it is in, as written. */
  sentence: string;
  /** Stage of the user's own word, or null. */
  stage: WordStage | null;
  /** The user's note for it, or null. */
  noteId: Id | null;
  /** The selection can grow by the word before / after it (same sentence). */
  canExtend: { before: boolean; after: boolean };
  /** It is more than one word. */
  phrase: boolean;
  /** The sentence's Turkish (library texts), shown on request. */
  translation?: string | null;
}

interface Props {
  pick: WordPick | null;
  /** The text's own glosses (library texts, stories). */
  glosses?: readonly TextGloss[];
  voice: VoicePref;
  /** "Hep tahmin ettir": ask for a guess before every meaning (off: the meaning at once). */
  alwaysGuess?: boolean;
  onClose: () => void;
  onExtend: (side: 'before' | 'after') => void;
  /** "Buradan dinle": listen-along from this sentence. */
  onListenHere?: () => void;
}

type Lookup =
  | { status: 'loading' }
  | { status: 'ready'; info: ReaderWordInfo; online: boolean }
  | { status: 'none'; reason: 'offline' | 'signIn' | 'notFound' };

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** The meanings of a pick: device first, then (online, signed in) the shared lexicon. */
function useWordLookup(pick: WordPick | null, glosses?: readonly TextGloss[]): Lookup {
  const auth = useAuth();
  const signedIn = auth.status === 'signed_in';
  const lemma = pick?.lemma ?? '';
  const written = pick?.written ?? '';
  const key = pick ? `${lemma}|${written}` : '';
  // New bank rows (the background download finishing) run a missed lookup again.
  const bankEpoch = useWordBankEpoch();
  const [state, setState] = useState<{ key: string; lookup: Lookup }>({
    key: '',
    lookup: { status: 'loading' },
  });
  useEffect(() => {
    if (!key) return;
    let live = true;
    const done = (lookup: Lookup) => live && setState({ key, lookup });
    void (async () => {
      try {
        let info = await lookupReaderWord(lemma, written, glosses);
        if (info.source) return done({ status: 'ready', info, online: false });
        if (!isOnline()) return done({ status: 'none', reason: 'offline' });
        // A device without the offline word bank fetches it and looks again (v0.5.3 A2):
        // a guest is never sent to sign in for a word the app ships.
        const bank = await fetchWordBank();
        if (!live) return;
        if (bank.status === 'done') {
          info = await lookupReaderWord(lemma, written, glosses);
          if (info.source) return done({ status: 'ready', info, online: false });
        }
        if (!signedIn) return done({ status: 'none', reason: 'signIn' });
        const res = await lookupLexicon(lemma, { more: false });
        if (!res.ok || res.senses.length === 0)
          return done({
            status: 'none',
            reason: res.ok || res.error !== 'offline' ? 'notFound' : 'offline',
          });
        const meanings: ReaderMeaning[] = res.senses.map((s) => ({
          meaning_tr: s.meaning_tr,
          gloss_en: s.gloss_en,
          pos: s.pos,
          lexicon_sense_id: s.lexicon_sense_id,
        }));
        done({
          status: 'ready',
          online: true,
          info: {
            term: lemma,
            source: 'lexicon',
            noteId: null,
            lexiconTermId: res.senses[0]?.lexicon_term_id ?? null,
            ipa: res.senses.find((s) => s.ipa)?.ipa ?? null,
            meanings,
          },
        });
      } catch (e) {
        void logError(e, 'reader.lookup');
        done({ status: 'none', reason: 'notFound' });
      }
    })();
    return () => {
      live = false;
    };
    // `key` identifies the pick; the rest of it never changes for the same key.
  }, [key, lemma, written, signedIn, glosses, bankEpoch]);
  return state.key === key ? state.lookup : { status: 'loading' };
}

export function WordSheet({
  pick,
  glosses,
  voice,
  alwaysGuess = false,
  onClose,
  onExtend,
  onListenHere,
}: Props) {
  const { t } = useTranslation();
  // "Daha fazla" stays open from word to word until the user closes it.
  const [more, setMore] = useState(false);
  return (
    <Sheet
      open={pick !== null}
      modal={false}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={
        pick ? (
          <span lang="en" className="block pr-14 text-page [overflow-wrap:anywhere]">
            {pick.written}
          </span>
        ) : (
          ''
        )
      }
      // Closed by tapping the word again, anywhere else, or Escape; a button for screen readers
      // and the keyboard is the last thing in the sheet.
      hideClose
      // On wide screens the sheet floats above the window's bottom edge with all its corners,
      // so it never looks cut off (2026-11-26 #11).
      className="sm:bottom-4 sm:max-h-[calc(100dvh-6rem)] sm:rounded-sheet"
    >
      {pick && (
        <SheetBody
          // The guess mode is part of the key: a "Hep tahmin ettir" setting that arrives after the
          // sheet opened starts it again in the right mode.
          key={`${pick.lemma}|${pick.written}|${pick.sentence}|${alwaysGuess}`}
          pick={pick}
          glosses={glosses}
          voice={voice}
          guessFirst={alwaysGuess}
          more={more}
          onMore={setMore}
          onExtend={onExtend}
          onListenHere={onListenHere}
          onDone={onClose}
        />
      )}
      {pick && (
        <DialogClose asChild>
          <button
            type="button"
            className="sr-only rounded-full focus-visible:not-sr-only focus-visible:mt-2 focus-visible:block focus-visible:min-h-11 focus-visible:w-full focus-visible:text-ui"
          >
            {t('reader.word.close')}
          </button>
        </DialogClose>
      )}
    </Sheet>
  );
}

function SheetBody({
  pick,
  glosses,
  voice,
  guessFirst,
  more,
  onMore,
  onExtend,
  onListenHere,
  onDone,
}: {
  pick: WordPick;
  glosses?: readonly TextGloss[];
  voice: VoicePref;
  guessFirst: boolean;
  more: boolean;
  onMore: (more: boolean) => void;
  onExtend: Props['onExtend'];
  onListenHere?: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const lookup = useWordLookup(pick, glosses);
  const [revealed, setRevealed] = useState(!guessFirst);
  const [showTr, setShowTr] = useState(false);
  const [chosen, setChosen] = useState(0);
  const [adding, setAdding] = useState(false);
  const [addedId, setAddedId] = useState<Id | null>(null);
  const speaker = usePronunciationBusy();
  const moreId = useId();
  const noteId = pick.noteId ?? addedId ?? (lookup.status === 'ready' ? lookup.info.noteId : null);
  const info = revealed && lookup.status === 'ready' ? lookup.info : null;
  const pos = info?.meanings[chosen]?.pos ?? info?.meanings[0]?.pos ?? null;

  // "Biliyorum" (v0.5.2, ADR 0063): a word the user knows, or a name, leaves the marks and the
  // coverage counts it as known. No card is made; "Geri al" takes it back.
  const markKnownWord = async () => {
    try {
      const added = await markManyKnown([pick.lemma]);
      onDone();
      toast.undo({
        title: t('reader.word.knownMarked', { term: pick.lemma }),
        undoLabel: t('ui.undo'),
        onUndo: () =>
          void unmarkKnownKeys(added).catch((e: unknown) => logError(e, 'reader.knownUndo')),
      });
    } catch (e) {
      void logError(e, 'reader.markKnown');
      toast({ title: t('reader.word.knownFailed'), tone: 'danger' });
    }
  };

  const save = async (term: string, m: ReaderMeaning, lexiconTermId: Id | null) => {
    setAdding(true);
    try {
      const res = await addNoteWithSenses({
        term,
        term_type: term.includes(' ') ? 'phrase' : 'word',
        lexicon_term_id: lexiconTermId,
        senses: [
          {
            meaning_tr: m.meaning_tr,
            pos: m.pos,
            gloss_en: m.gloss_en,
            lexicon_sense_id: m.lexicon_sense_id,
            source_sentence: pick.sentence,
            span: locateTerm(pick.sentence, pick.written),
          },
        ],
      });
      setAddedId(res.note.id);
      toast({ title: t('reader.word.added', { term: res.note.term }), tone: 'success' });
    } catch (e) {
      void logError(e, 'reader.addCard');
      toast({ title: t('reader.word.addFailed'), tone: 'danger' });
    } finally {
      setAdding(false);
    }
  };

  const add = () => {
    if (lookup.status !== 'ready') return;
    const m = lookup.info.meanings[chosen] ?? lookup.info.meanings[0];
    if (!m) return;
    void save(
      pick.phrase ? pick.lemma : lookup.info.term || pick.lemma,
      m,
      lookup.info.lexiconTermId,
    );
  };

  const known = () => (
    <Button
      type="button"
      size="lg"
      variant="tonal"
      wrap
      className="flex-1 px-4"
      onClick={() => void markKnownWord()}
      data-testid="reader-mark-known"
    >
      {t('reader.word.markKnown')}
    </Button>
  );
  const others = info ? info.meanings.slice(0, 4).filter((_, i) => i !== chosen) : [];
  const lemma = pick.lemma !== pick.written.toLowerCase() ? pick.lemma : null;
  const facts = [
    pick.stage && t(`reader.stage.${pick.stage}`),
    pos && t(`reader.pos.${pos}`, { defaultValue: pos }),
  ].filter(Boolean);

  return (
    <div className="-mt-4 flex flex-col gap-5 pl-1">
      <IconButton
        icon="speaker"
        variant="secondary"
        label={t('reader.word.listen')}
        tooltip={false}
        aria-busy={speaker.busy}
        className={cn('top-9 right-5 sm:right-6', speaker.busy && 'motion-safe:animate-pulse')}
        // Beside the word, as in the sample; the title leaves room for it.
        style={{ position: 'absolute' }}
        onClick={() =>
          speaker.run(
            // The form the user tapped ("went"), as the title shows it, not the lemma (B12).
            () => void playPronunciation(pick.written, voice),
          )
        }
      />

      <div className="flex flex-col gap-1 pr-14" aria-live="polite">
        {!revealed ? (
          <p className="text-body text-fg-muted">{t('reader.word.guessHint')}</p>
        ) : lookup.status === 'loading' ? (
          <p className="text-body text-fg-muted">{t('reader.word.loading')}</p>
        ) : lookup.status === 'none' ? (
          <p className="text-body text-fg">{t(`reader.word.none.${lookup.reason}`)}</p>
        ) : (
          <div data-testid="reader-meanings" className="flex flex-col gap-1">
            <p className="text-word font-semibold text-fg [overflow-wrap:anywhere]">
              {(lookup.info.meanings[chosen] ?? lookup.info.meanings[0])?.meaning_tr}
            </p>
            {others.length > 0 && (
              <p className="text-body text-fg-muted">
                {others.map((m) => m.meaning_tr).join(' · ')}
              </p>
            )}
          </div>
        )}
        {lemma && (
          <p className="text-meta text-fg-muted">{t('reader.word.lemma', { lemma })}</p>
        )}
        {noteId && (
          <div className="mt-2 flex flex-col gap-0.5">
            <p className="text-ui font-medium text-fg">{t('reader.word.inCards')}</p>
            <EncounterLine noteId={noteId} />
          </div>
        )}
      </div>

      {!revealed ? (
        <div className="flex flex-wrap gap-2.5">
          {!noteId && known()}
          <Button
            size="lg"
            wrap
            className="flex-[1.4] px-4"
            onClick={() => setRevealed(true)}
            data-testid="reader-reveal"
          >
            {t('reader.word.reveal')}
          </Button>
        </div>
      ) : noteId ? null : lookup.status === 'none' ? (
        <OwnMeaning
          busy={adding}
          known={known()}
          onAdd={(meaning) =>
            void save(
              pick.phrase ? pick.lemma : pick.lemma || pick.written,
              { meaning_tr: meaning, gloss_en: null, pos: null, lexicon_sense_id: null },
              null,
            )
          }
        />
      ) : (
        <div className="flex flex-wrap gap-2.5">
          {known()}
          <Button
            size="lg"
            wrap
            className="flex-[1.4] px-4"
            loading={adding}
            disabled={lookup.status === 'loading'}
            onClick={add}
            data-testid="reader-add-card"
          >
            {t('reader.word.addCard')}
          </Button>
        </div>
      )}

      {more && (
        <div id={moreId} className="flex flex-col gap-5 pt-1" data-testid="reader-word-details">
          <div className="flex flex-col gap-1">
            <p lang="en" className="font-serif text-title text-fg">
              <Highlighted sentence={pick.sentence} written={pick.written} />
            </p>
            {pick.translation &&
              (showTr ? (
                <p lang="tr" className="text-ui text-fg-muted" data-testid="reader-sentence-tr">
                  {pick.translation}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTr(true)}
                  className="-mx-2 min-h-11 self-start rounded-full px-2 text-left text-ui font-medium text-accent-text hover:bg-hover"
                >
                  {t('reader.word.showTranslation')}
                </button>
              ))}
          </div>
          {(facts.length > 0 || info?.ipa || lookup.status === 'ready') && (
            <p className="text-ui text-fg-muted empty:hidden">
              {facts.join(' · ')}
              {info?.ipa && (
                <>
                  {facts.length > 0 && ' · '}
                  <span lang="en" className="font-serif">
                    /{info.ipa.replace(/^\/|\/$/g, '')}/
                  </span>
                </>
              )}
            </p>
          )}
          {info && !noteId && info.meanings.length > 1 && (
            <MeaningChoice meanings={info.meanings} chosen={chosen} onChoose={setChosen} />
          )}
          {info && lookup.status === 'ready' && lookup.online && (
            <p className="text-meta text-fg-muted">{t('reader.word.fromOnline')}</p>
          )}
          {(pick.canExtend.before || pick.canExtend.after || onListenHere) && (
            <div className="flex flex-wrap gap-2">
              {pick.canExtend.before && (
                <Button variant="secondary" size="sm" onClick={() => onExtend('before')}>
                  {t('reader.word.extendBefore')}
                </Button>
              )}
              {pick.canExtend.after && (
                <Button variant="secondary" size="sm" onClick={() => onExtend('after')}>
                  {t('reader.word.extendAfter')}
                </Button>
              )}
              {onListenHere && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onListenHere}
                  data-testid="reader-listen-here"
                >
                  {t('reader.word.listenHere')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="-my-2 self-center text-fg-muted"
        aria-expanded={more}
        aria-controls={more ? moreId : undefined}
        onClick={() => onMore(!more)}
        data-testid="reader-word-more"
      >
        {more ? t('reader.word.less') : t('reader.word.more')}
      </Button>
    </div>
  );
}

/** Which of several meanings goes on the card (the first one unless the user picks another). */
function MeaningChoice({
  meanings,
  chosen,
  onChoose,
}: {
  meanings: readonly ReaderMeaning[];
  chosen: number;
  onChoose: (i: number) => void;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={labelId} className="text-ui font-medium text-fg">
        {t('reader.word.choose')}
      </h3>
      <ul aria-labelledby={labelId} className="flex flex-col gap-1.5">
        {meanings.slice(0, 4).map((m, i) => (
          <li key={`${m.lexicon_sense_id ?? ''}${i}`}>
            <button
              type="button"
              aria-pressed={chosen === i}
              onClick={() => onChoose(i)}
              className={cn(
                'flex min-h-12 w-full items-center gap-3 rounded-control px-4 py-2 text-left transition-colors duration-(--duration-micro)',
                chosen === i ? 'bg-accent-soft' : 'bg-field hover:bg-field-hover',
              )}
            >
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span className="text-body font-medium text-fg">{m.meaning_tr}</span>
                {m.pos && (
                  <span className="text-meta text-fg-muted">
                    {t(`reader.pos.${m.pos}`, { defaultValue: m.pos })}
                  </span>
                )}
              </span>
              {chosen === i && <Icon name="check" size={18} className="shrink-0 text-accent-text" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** No meaning on this device: type one and add the card here, with the sentence (B13). */
function OwnMeaning({
  busy,
  known,
  onAdd,
}: {
  busy: boolean;
  /** The "Biliyorum" button, beside "Kartlarıma ekle". */
  known: ReactNode;
  onAdd: (meaning: string) => void;
}) {
  const { t } = useTranslation();
  const [meaning, setMeaning] = useState('');
  const value = meaning.trim();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onAdd(value);
      }}
    >
      <TextField
        label={t('reader.word.ownMeaning')}
        hint={t('reader.word.ownMeaningHint')}
        value={meaning}
        maxLength={200}
        autoComplete="off"
        onChange={(e) => setMeaning(e.target.value)}
        data-testid="reader-own-meaning"
      />
      <div className="flex flex-wrap gap-2.5">
        {known}
        <Button type="submit" size="lg" wrap className="flex-[1.4] px-4" loading={busy} disabled={!value}>
          {t('reader.word.addCard')}
        </Button>
      </div>
    </form>
  );
}

/** The sentence with the picked words in bold. */
function Highlighted({ sentence, written }: { sentence: string; written: string }) {
  const span = locateTerm(sentence, written);
  if (!span) return <>{sentence}</>;
  return (
    <>
      {sentence.slice(0, span[0])}
      <strong className="font-semibold">{sentence.slice(span[0], span[1])}</strong>
      {sentence.slice(span[1])}
    </>
  );
}
