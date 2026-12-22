// The reader, /oku/:textId (v0.5 İP1, decision 0043). Every text the app gets (pasted, PDF,
// article, photo, library, story) opens here: words drawn by what the user knows, "Bu metnin
// %96'sını biliyorsun", tap a word to guess then see it and add it as a card, "Dinleyerek
// oku", and the reading state (position, time, finished, "kolaydı / uygundu / zordu"). Everything
// works offline; the text never leaves the device except through the user's own sync.
//
// v0.5.1 (decision 0054): a library text reads from its shared sentences (graded_bodies,
// fetched once and kept), with each sentence's Turkish on request and its recorded audio for
// "Dinleyerek oku"; `/oku/<library id>` opens (or makes) the user's reading row for it; the
// position is tracked while scrolling (not measured after the screen is gone); a word the user
// has a card for shows its meaning at once; the colour legend shows once; and the end of the
// text sums up its new words and adds several at once.
//
// v0.7 (decision 0095): "Türkçe" turns the whole text to Turkish in the same place (never under
// the English), "Renkler" colours the parts of the sentences in either language, and the word
// sheet shows the word's sentence in both. A library text brings its Turkish with it; the user's
// own text is sent for it only after a tap here.
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  analysedSentences,
  analysedTitle,
  needsNoTap,
  getText,
  loadReaderKnowledge,
  logError,
  markReaderLegendSeen,
  readerKnowledgeSignature,
  readerLegendSeen,
  recordReaderEncounters,
  saveReadingProgress,
  setTextFeedback,
  setTextFinished,
  type ReaderKnowledge,
  type TextGloss,
} from '@/data';
import {
  getGradedBody,
  GradedUnavailableError,
  openGradedById,
  setGradedTextBody,
} from '@/data/library';
import { readingSlice } from '@/domain/encounters';
import { gradedReaderBody, type GradedSentenceRow, type GradedSpan } from '@/domain/library';
import { buildReaderView, knownPercent, newWordsIn, type NewWord } from '@/domain/readerView';
import {
  sentenceAt,
  tokenizeReaderText,
  wordCount,
  type TokenizedText,
} from '@/domain/readerTokens';
import { readerPath, TEXT_FEEDBACKS, type ReaderText, type TextFeedback } from '@/domain/texts';
import { missingTurkish, shownSentences, titleTurkish } from '@/domain/readerSentences';
import type { Id } from '@/domain/types';
import { storyCoverage, storyEncounterNotes } from '@/domain/story';
import { possessiveAccusativeSuffix } from '@/domain/trSuffix';
import { PartLegend } from '@/features/sentence';
import { ThemePicker } from '@/features/settings/ThemePicker';
import { useAppSettings } from '@/features/settings/useAppSettings';
import { StoryEnd, StoryGlossary } from '@/features/story/StoryParts';
import {
  Button,
  buttonClasses,
  Card,
  Chip,
  cn,
  DropdownMenu,
  EmptyState,
  IconButton,
  Sheet,
  Skeleton,
  toast,
} from '@/ui';
import { useTabTitle } from '@/lib/tabTitle';
import { AnalysisNote, type NoteState } from './AnalysisNote';
import { KeepPlace } from './KeepPlace';
import { MARK_CLASS } from './marks';
import { NewWordsSheet, type NewWordItem } from './NewWordsSheet';
import { ReaderBody, type Selection } from './ReaderBody';
import {
  AlwaysGuessSwitch,
  DifficultyPicker,
  HighlightSwitch,
  ListenSpeedPicker,
  TextSizePicker,
} from './ReadingSettings';
import { TEXT_SCALE, useReaderPrefs } from './readerPrefs';
import { TurkishBody } from './TurkishBody';
import { useAnalysis, type AnalysisStatus } from './useAnalysis';
import { useListenAlong } from './useListenAlong';
import { useVoicedClips } from './useVoicedClips';
import { WordSheet, type WordPick } from './WordSheet';

/** Where ✕ goes when there is no page to go back to (Oku). */
export const READER_EXIT = '/oku';
/**
 * The first entry of a page load always has the location key "default"; with the load's time
 * it still names one opening (a remount counts nothing again, a later visit does).
 */
const PAGE_LOAD = Date.now().toString(36);
const openingKey = (key: string) => (key === 'default' ? `default:${PAGE_LOAD}` : key);
/**
 * Bottom of the sticky top bar: a sentence under it is not on screen. Measured, because the bar
 * takes a second row with large text and a line about the Turkish.
 */
const topBar = () =>
  (document.querySelector('[data-reader-bar]')?.getBoundingClientRect().height ?? 64) + 8;
/** How many sentences one tap on "Cümle" asks for: the sentence and the next few. */
const SENTENCE_ASK = 12;
/** The position is saved this long after scrolling stops (one write per pause, not per frame). */
const SCROLL_SAVE_MS = 1500;

export function ReaderPage() {
  const { textId = '' } = useParams();
  const text = useLiveQuery(async () => (await getText(textId)) ?? null, [textId]);
  if (text === undefined) return <ReaderSkeleton />;
  if (text === null) return <LibraryRedirect key={textId} id={textId} />;
  if (text.kind === 'graded') return <GradedReader key={text.id} text={text} />;
  return <Reader key={text.id} text={text} />;
}

/**
 * `/oku/<library id>` (a suggestion on Bugün or Oku): the user's reading row for that
 * library text, made when needed, replaces the address. Otherwise "Metin bulunamadı".
 */
function LibraryRedirect({ id }: { id: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<'opening' | 'missing' | 'offline'>('opening');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    openGradedById(id)
      .then((rowId) => {
        if (!live) return;
        if (rowId) void navigate(readerPath(rowId), { replace: true });
        else setState('missing');
      })
      .catch((e: unknown) => {
        if (!live) return;
        // Not on this device yet and no internet: say so (no reading row is made, B5).
        if (e instanceof GradedUnavailableError && e.reason === 'offline') return setState('offline');
        if (!(e instanceof GradedUnavailableError)) void logError(e, 'reader.openLibrary');
        setState('missing');
      });
    return () => {
      live = false;
    };
  }, [id, navigate, attempt]);
  if (state === 'missing') return <NotFound />;
  if (state === 'opening') return <ReaderSkeleton />;
  return (
    <>
      <TopBar />
      <div className="mx-auto max-w-(--page-reading) px-5 pt-6 sm:px-6">
        <EmptyState
          pageTitle
          title={t('reader.graded.unavailableTitle')}
          description={t('reader.graded.offline')}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setState('opening');
                setAttempt((n) => n + 1);
              }}
            >
              {t('reader.graded.retry')}
            </Button>
          }
        />
      </div>
    </>
  );
}

/** The knowledge model, reloaded when a card, an answer or a "Biliyorum" word changes it. */
function useReaderKnowledge(): ReaderKnowledge | null {
  const sig = useLiveQuery(() => readerKnowledgeSignature(), []);
  const [k, setK] = useState<ReaderKnowledge | null>(null);
  useEffect(() => {
    if (sig === undefined) return;
    let live = true;
    loadReaderKnowledge()
      .then((next) => live && setK(next))
      .catch((e: unknown) => void logError(e, 'reader.knowledge'));
    return () => {
      live = false;
    };
  }, [sig]);
  return k;
}

/**
 * Close on the left; one quiet "Diğer" menu, listen and the two switches "Renkler" and "Türkçe"
 * on the right (ADR 0092, 0095). No title and no line: the text is the page. With large text
 * the switches take a row of their own. `note`: one line about the Turkish that is not there.
 */
function TopBar({ children, note }: { children?: React.ReactNode; note?: React.ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Back where the user came from (Bugün, Oku, the add sheet); a direct link goes to Oku.
  const close = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate(READER_EXIT);
  };
  return (
    <header data-reader-bar className="safe-top sticky top-0 z-20 bg-canvas/95 backdrop-blur-md">
      {/* The bar is always in sight: focusing one of its buttons must not scroll the text away
          (the page's scroll-padding would, for a sticky element). */}
      <div className="mx-auto flex min-h-16 max-w-(--page-reading) flex-wrap items-center justify-end gap-x-1 gap-y-2 px-4 py-2.5 sm:px-6 [&_button]:-scroll-mt-32">
        <IconButton
          icon="x"
          variant="secondary"
          label={t('reader.close')}
          tooltip={false}
          onClick={close}
          className="mr-auto"
        />
        {children}
      </div>
      {note && <div className="mx-auto max-w-(--page-reading) px-7 pt-1 pb-3 sm:px-6">{note}</div>}
    </header>
  );
}

/** "Renkler", "Türkçe": a pill that is night blue while on (approved sample, decision 0095). */
function TopSwitch({ on, label, onToggle, testId }: { on: boolean; label: string; onToggle: () => void; testId: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      data-testid={testId}
      className={cn(
        'min-h-11 rounded-full px-3.5 text-ui font-semibold transition-colors duration-(--duration-micro)',
        on ? 'bg-accent text-accent-fg' : 'bg-field text-fg hover:bg-field-hover',
      )}
    >
      {label}
    </button>
  );
}

function ReaderSkeleton() {
  const { t } = useTranslation();
  return (
    <>
      <TopBar />
      <div className="mx-auto max-w-(--page-reading) px-7 pt-5 sm:px-6" aria-busy="true">
        <span className="sr-only">{t('reader.loading')}</span>
        <Skeleton className="mb-4 h-10 w-2/3" />
        <Skeleton className="mb-8 h-4 w-40" />
        <Skeleton lines={10} />
      </div>
    </>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <>
      <TopBar />
      <h1 className="sr-only">{t('reader.notFound.title')}</h1>
      <div className="mx-auto max-w-(--page-reading) px-5 pt-6 sm:px-6">
        <EmptyState
          pageTitle
          title={t('reader.notFound.title')}
          description={t('reader.notFound.body')}
          action={
            <Link to={READER_EXIT} className={buttonClasses({ variant: 'secondary' })}>
              {t('reader.notFound.cta')}
            </Link>
          }
        />
      </div>
    </>
  );
}

// ------------------------------------------------------------------ library texts

/** A library text's sentences on the reader's side: one per reader sentence. */
interface GradedExtras {
  spans: GradedSpan[];
  sentences: GradedSentenceRow[];
  /** The text's own glosses (graded_bodies.glosses): the word sheet's meaning for them. */
  glosses: TextGloss[];
}

type BodyState =
  | { status: 'loading' }
  | { status: 'ready'; body: string; extras: GradedExtras }
  | { status: 'unavailable'; reason: 'offline' | 'no_backend' | 'not_found' };

function GradedReader({ text }: { text: ReaderText }) {
  const { t } = useTranslation();
  const gid = text.graded_id ?? '';
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<BodyState>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    getGradedBody(gid)
      .then((b) => {
        if (!live) return;
        const built = gradedReaderBody(b.sentences);
        setState({
          status: 'ready',
          body: built.body,
          extras: { spans: built.spans, sentences: b.sentences, glosses: b.glosses ?? [] },
        });
      })
      .catch((e: unknown) => {
        if (!live) return;
        if (!(e instanceof GradedUnavailableError)) void logError(e, 'reader.gradedBody');
        setState({
          status: 'unavailable',
          reason: e instanceof GradedUnavailableError ? e.reason : 'not_found',
        });
      });
    return () => {
      live = false;
    };
  }, [gid, attempt]);

  // The reading row keeps the text's plain body (progress, "Devam et", decision 0054).
  const readyBody = state.status === 'ready' ? state.body : null;
  useEffect(() => {
    if (readyBody === null || readyBody === text.body) return;
    void setGradedTextBody(text.id, readyBody).catch(
      (e: unknown) => void logError(e, 'reader.gradedBody.save'),
    );
  }, [readyBody, text.id, text.body]);

  if (state.status === 'ready')
    return <Reader text={{ ...text, body: state.body }} graded={state.extras} />;
  // Not on the device yet but read before: the stored text, without its Turkish and audio.
  if (text.body.trim()) return <Reader text={text} graded={null} />;
  if (state.status === 'loading') return <ReaderSkeleton />;
  return (
    <>
      <TopBar />
      <div className="mx-auto max-w-(--page-reading) px-5 pt-6 sm:px-6">
        <EmptyState
          pageTitle
          title={t('reader.graded.unavailableTitle')}
          description={t(`reader.graded.${state.reason === 'offline' ? 'offline' : 'missing'}`)}
          action={
            state.reason === 'offline' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setState({ status: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('reader.graded.retry')}
              </Button>
            ) : undefined
          }
        />
      </div>
    </>
  );
}

// ------------------------------------------------------------------ the reader

/**
 * Body offset of the first sentence on screen (below the top bar), for resuming; the last one
 * when every sentence is above; null when the text is not on screen (the reader is closing).
 */
function visibleOffset(tokens: TokenizedText): number | null {
  const s = visibleSentence();
  return s === null ? null : (tokens.sentences[s]?.start ?? 0);
}

/** Index of that sentence, in either language; null when the text is not on screen. */
function visibleSentence(): number | null {
  const els = document.querySelectorAll<HTMLElement>('[data-s]');
  if (els.length === 0) return null;
  const bar = topBar();
  // Sentences are in reading order, so their bottoms only grow: a binary search measures ~15
  // of them instead of every one above the screen (long texts on slow phones, B19).
  let lo = 0;
  let hi = els.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (els[mid]!.getBoundingClientRect().bottom > bar) hi = mid;
    else lo = mid + 1;
  }
  return Number((els[lo] ?? els[els.length - 1]!).dataset.s);
}

const holdSentence = () => {
  const s = visibleSentence();
  return s === null ? null : document.getElementById(`reader-s-${s}`);
};

/** What the line about the Turkish says, or null for no line. */
function noteFor(o: { status: AnalysisStatus; own: boolean; missing: number; coloursMissing: boolean }): NoteState | null {
  if (o.status === 'busy') return o.own ? 'busy' : null;
  if (o.missing > 0) {
    if (o.status === 'idle') return 'invite';
    if (o.status === 'partial') return 'more';
    if (o.status !== 'done') return o.status;
  }
  return o.coloursMissing ? 'colours' : null;
}

function Reader({ text, graded = null }: { text: ReaderText; graded?: GradedExtras | null }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { settings } = useAppSettings();
  const k = useReaderKnowledge();
  const tokens = useMemo(
    () =>
      tokenizeReaderText(
        text.body,
        graded ? { sentences: graded.spans.map((s) => [s.start, s.end] as const) } : {},
      ),
    [text.body, graded],
  );
  const view = useMemo(() => (k ? buildReaderView(tokens, k, k.noteTerms) : null), [tokens, k]);
  // Meanings the text itself carries: a library text's glosses, a story's glossed words. The
  // word sheet shows them offline and for guests too (B1).
  const textGlosses = useMemo<TextGloss[]>(() => {
    if (graded) return graded.glosses;
    const s = text.story;
    if (!s) return [];
    return [
      ...s.glossed.map((g) => ({ word: g.lemma, tr: g.gloss_tr })),
      ...s.targets.flatMap((g) => (g.gloss_tr ? [{ word: g.lemma, tr: g.gloss_tr }] : [])),
    ];
  }, [graded, text.story]);
  const sentences = useMemo(
    () => tokens.sentences.map((s) => text.body.slice(s.start, s.end)),
    [tokens, text.body],
  );
  // A library text: each reader sentence's own row (Turkish, recorded audio).
  const sentenceRows = useMemo(() => {
    if (!graded) return null;
    const byStart = new Map(graded.spans.map((s) => [s.start, graded.sentences[s.index] ?? null]));
    return tokens.sentences.map((s) => byStart.get(s.start) ?? null);
  }, [graded, tokens]);
  const voice = settings?.voice ?? 'en-US';
  const clips = useVoicedClips(sentenceRows, voice);
  const [prefs, setPrefs] = useReaderPrefs();
  const listen = useListenAlong(
    sentences,
    voice,
    // Only a library text can have shared recorded audio; a story is the user's own (B17).
    text.kind === 'graded',
    undefined,
    clips,
    Number(prefs.rate),
  );
  const highlight = settings?.reader_highlight !== false;
  const alwaysGuess = settings?.reader_always_guess === true;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const finished = text.finished_at !== null;

  // ---- Turkish and the parts of the sentences (decision 0095). "Türkçe" turns the text in its
  // place and is off at every opening; "Renkler" is remembered on this device.
  const [turkish, setTurkish] = useState(false);
  const [openSentence, setOpenSentence] = useState<number | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const stored = useLiveQuery(() => analysedSentences(text.id), [text.id]);
  const analysed = useMemo(
    () => shownSentences(sentences, stored ?? new Map(), sentenceRows?.map((r) => r?.tr)),
    [sentences, stored, sentenceRows],
  );
  const missing = useMemo(() => missingTurkish(sentences, analysed), [sentences, analysed]);
  const anyParts = useMemo(() => analysed.some((a) => a?.parts), [analysed]);
  const run = useAnalysis(text.id);
  // Only the user's own text is sent for its Turkish; a library text comes with it.
  const own = text.kind !== 'graded';
  // The marks rest once there are colours to see in their place.
  const coloured = prefs.colours && anyParts;
  const note =
    stored !== undefined && (turkish || prefs.colours)
      ? noteFor({ status: run.status, own, missing, coloursMissing: prefs.colours && !anyParts })
      : null;
  // A library text opened before its colours were made: fetched again, nothing of the user's goes
  // out. A text the user brought is never asked for here.
  const { ask } = run;
  const refresh = !own && prefs.colours && stored !== undefined && !anyParts;
  useEffect(() => {
    if (refresh) ask({ from: 0 });
  }, [refresh, ask]);
  // A text the app wrote gets its Turkish without a tap; when that was interrupted (the app was
  // closed, no connection), once more at this opening.
  const askedAgain = useRef(false);
  const goOn = needsNoTap(text) && stored !== undefined && missing > 0;
  useEffect(() => {
    if (!goOn || askedAgain.current) return;
    askedAgain.current = true;
    ask({ from: 0 });
  }, [goOn, ask]);
  const askText = () => run.ask({ from: visibleSentence() ?? 0 });
  const askSentence = (s: number) => run.ask({ from: s, max: SENTENCE_ASK });
  const progress = { done: sentences.length - missing, total: sentences.length };
  const toggleTurkish = () => {
    setSelection(null);
    setOpenSentence(null);
    if (!turkish && own && missing > 0) askText();
    setTurkish(!turkish);
  };
  const toggleColours = () => {
    const on = !prefs.colours;
    if (on && own && (missing > 0 || !anyParts)) askText();
    if (on && !prefs.coloursExplained) setLegendOpen(true);
    setPrefs({ colours: on, coloursExplained: prefs.coloursExplained || on });
  };
  const storedTitle = useLiveQuery(() => analysedTitle(text.id), [text.id]);
  const titleTr = turkish ? (storedTitle ?? titleTurkish(text.title, analysed)) : null;

  // ---- encounters: once per note per text (recordReaderEncounters keeps the per-text list).
  // The knowledge model reloads when a card is added, so a word added while reading (from the
  // word sheet or "Yeni kelimeler") is counted for this text too, not only the words that
  // were cards when it opened (2026-11-26 #11).
  const counted = useRef(new Set<Id>());
  useEffect(() => {
    if (!view || !k) return;
    const ids = [
      ...new Set([
        ...view.metTerms.map((term) => k.noteIdOf(term)).filter((x): x is Id => x !== null),
        // A daily story counts its target words (İP8) even where a form was not recognised.
        ...storyEncounterNotes(text.story),
      ]),
    ].filter((id) => !counted.current.has(id));
    for (const id of ids) counted.current.add(id);
    const source = text.kind === 'story' ? 'story' : 'reader';
    if (ids.length)
      void recordReaderEncounters(text.id, openingKey(location.key), ids, undefined, source).catch(
        (e: unknown) => void logError(e, 'reader.encounters'),
      );
  }, [view, k, text.id, text.kind, text.story, location.key]);

  // ---- position: followed while the text is on screen (scrolling, resuming, listening), so
  // leaving saves where the user was, not what a screen being taken down happens to show.
  const offset = useRef(text.progress_offset);
  // After resuming, the position stays the resumed sentence until the user scrolls: the
  // programmatic scroll would otherwise record the sentence half under the top bar, and each
  // opening would move the resume point back (B9).
  const pinned = useRef(false);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (pinned.current) return;
      const at = visibleOffset(tokens);
      if (at !== null) offset.current = at;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const unpin = () => {
      pinned.current = false;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', unpin, { passive: true });
    window.addEventListener('touchstart', unpin, { passive: true });
    window.addEventListener('keydown', unpin);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', unpin);
      window.removeEventListener('touchstart', unpin);
      window.removeEventListener('keydown', unpin);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [tokens]);

  // ---- reading time (activity-based, idle gaps capped) and position, saved on leave / hide.
  const acc = useRef(0);
  const last = useRef(0);
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  const flush = useCallback(() => {
    const now = Date.now();
    acc.current += readingSlice(last.current, now);
    last.current = now;
    const add = acc.current;
    acc.current = 0;
    const cur = textRef.current;
    const at = cur.finished_at !== null ? cur.progress_offset : offset.current;
    void saveReadingProgress(cur.id, at, add).catch(
      (e: unknown) => void logError(e, 'reader.progress'),
    );
  }, []);
  useEffect(() => {
    last.current = Date.now();
    const activity = () => {
      const now = Date.now();
      acc.current += readingSlice(last.current, now);
      last.current = now;
    };
    const vis = () => {
      if (document.visibilityState === 'hidden') flush();
      else last.current = Date.now();
    };
    window.addEventListener('scroll', activity, { passive: true });
    window.addEventListener('pointerdown', activity, { passive: true });
    window.addEventListener('keydown', activity);
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('scroll', activity);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);
  // A write started in `pagehide` may not land before a reload tears the page down, so the
  // position is also saved shortly after the user stops scrolling: a reload then reopens
  // where they were, not where they were last time they left (kelimeler-okuma #8).
  useEffect(() => {
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, SCROLL_SAVE_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer);
    };
  }, [flush]);
  // Listening counts as reading.
  const speaking = listen.current;
  useEffect(() => {
    if (speaking === null) return;
    const now = Date.now();
    acc.current += readingSlice(last.current, now);
    last.current = now;
  }, [speaking]);

  // ---- resume where the user left off.
  useTabTitle(text.title);
  const [resumed] = useState(() => !finished && text.progress_offset > 0);
  const [resumeAt] = useState(text.progress_offset);
  const didResume = useRef(false);
  useEffect(() => {
    // Once, when the text first renders, at the position it was opened with.
    if (!resumed || didResume.current || tokens.sentences.length === 0) return;
    didResume.current = true;
    const s = sentenceAt(tokens, resumeAt);
    document.getElementById(`reader-s-${s}`)?.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -80);
    offset.current = tokens.sentences[s]?.start ?? resumeAt;
    pinned.current = true;
  }, [resumed, resumeAt, tokens]);

  // ---- listen-along follows the sentence (and is where the user is).
  useEffect(() => {
    if (speaking === null) return;
    pinned.current = false;
    document
      .getElementById(`reader-s-${speaking}`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speaking]);

  // ---- word selection. The word sheet is non-modal: a press on another word must not close
  // it (the sheet would otherwise take the "outside" press as a dismissal), it moves it; a
  // press on the same word closes it.
  const pressedWord = useRef(0);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-testid="reader-text"] :is([data-t], [role="button"])'))
        pressedWord.current = Date.now();
    };
    // A key (Escape) always closes.
    const onKey = () => {
      pressedWord.current = 0;
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
  const closeSheet = useCallback(() => {
    if (Date.now() - pressedWord.current < 600) return;
    // The sheet is not modal, so nothing gives the focus back: return it to the word, or a
    // keyboard user would start again at the top of the page.
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('[role="dialog"]'))
      document
        .querySelector<HTMLElement>('[data-testid="reader-text"] [aria-expanded="true"]')
        ?.focus({ preventScroll: true });
    setSelection(null);
    setOpenSentence(null);
  }, []);
  const onSentence = useCallback((s: number) => setOpenSentence((cur) => (cur === s ? null : s)), []);
  const onWord = useCallback(
    (i: number) => {
      const tok = tokens.tokens[i];
      if (!tok || !/\p{L}/u.test(tok.text)) return;
      const ph = view?.phrases.find((p) => i >= p.first && i < p.end);
      const next = ph ? { first: ph.first, end: ph.end } : { first: i, end: i + 1 };
      setSelection((cur) =>
        cur && cur.first === next.first && cur.end === next.end ? null : next,
      );
    },
    [tokens, view],
  );
  const extend = (side: 'before' | 'after') =>
    setSelection((sel) => {
      if (!sel) return sel;
      const sen = tokens.sentences[tokens.tokens[sel.first]!.sentence]!;
      if (side === 'before' && sel.first > sen.firstToken) return { ...sel, first: sel.first - 1 };
      if (side === 'after' && sel.end < sen.endToken) return { ...sel, end: sel.end + 1 };
      return sel;
    });
  const pick = useMemo<WordPick | null>(() => {
    if (!selection || !k) return null;
    const first = tokens.tokens[selection.first]!;
    const lastTok = tokens.tokens[selection.end - 1]!;
    const sen = tokens.sentences[first.sentence]!;
    const phrase = selection.end - selection.first > 1;
    const written = text.body.slice(first.start, lastTok.end);
    const words = tokens.tokens.slice(selection.first, selection.end);
    const lemma = phrase
      ? [k.lemmatize(words[0]!.norm), ...words.slice(1).map((w) => w.norm)].join(' ')
      : (view?.lemmas[selection.first] ?? k.lemmatize(first.norm));
    const noteTerm = view?.noteTerms[selection.first] ?? null;
    const ownTerm = noteTerm && (!phrase || noteTerm === lemma) ? noteTerm : phrase ? lemma : null;
    const noteId = ownTerm ? k.noteIdOf(ownTerm) : null;
    return {
      written,
      lemma,
      sentence: text.body.slice(sen.start, sen.end),
      stage: noteId && ownTerm ? k.stage(ownTerm) : null,
      noteId,
      canExtend: {
        before: selection.first > sen.firstToken,
        after: selection.end < sen.endToken && selection.end - selection.first < 6,
      },
      phrase,
    };
  }, [selection, k, tokens, view, text.body]);

  // ---- the sentence of the sheet: the tapped word's, or the one tapped in the Turkish text.
  const shown = selection ? tokens.tokens[selection.first]!.sentence : openSentence;
  const inSentence = shown !== null && (turkish || prefs.view === 'sentence');
  const shownMissing = inSentence && stored !== undefined && !analysed[shown];
  // The open sentence has the same line and button in its sheet: once is enough.
  const topNote = shownMissing ? null : note;
  // Asked for once in this text, the next sentences need no tap of their own; the daily limit
  // is not knocked on again.
  const askedHere = run.status !== 'idle' && run.status !== 'limit' && run.status !== 'signin';
  const askShown = useRef(askSentence);
  useEffect(() => {
    askShown.current = askSentence;
  });
  useEffect(() => {
    if (shownMissing && askedHere && shown !== null) askShown.current(shown);
    // Once per sentence shown: how the asking ends must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, shownMissing]);

  // ---- a daily story's target words, drawn in bold (İP8).
  const targets = useMemo(() => {
    if (!view || !text.story) return undefined;
    const lemmas = new Set(text.story.targets.filter((x) => x.used).map((x) => x.lemma));
    const out = new Set<number>();
    view.lemmas.forEach((l, i) => {
      const term = view.noteTerms[i];
      if (lemmas.has(l) || (term && lemmas.has(term))) out.add(i);
    });
    return out;
  }, [view, text.story]);

  // ---- the words that were new when the text opened (the end-of-text summary).
  const [newWords, setNewWords] = useState<NewWord[] | null>(null);
  if (view && newWords === null) setNewWords(newWordsIn(tokens, view));
  const [newWordsOpen, setNewWordsOpen] = useState(false);
  const addedCount = useMemo(
    () => (k && newWords ? newWords.filter((w) => k.noteIdOf(w.lemma) !== null).length : 0),
    [k, newWords],
  );
  const toAdd = useMemo<NewWordItem[]>(
    () =>
      k && newWords
        ? newWords
            .filter((w) => k.noteIdOf(w.lemma) === null)
            .map((w) => ({
              lemma: w.lemma,
              written: w.written,
              sentence: sentences[w.sentence] ?? '',
            }))
        : [],
    [k, newWords, sentences],
  );

  // A daily story is measured as it was accepted: without its target words, the lesson (B8).
  const storyTargets = text.story?.targets;
  const coverage = useMemo(() => {
    if (!view || !k) return null;
    if (storyTargets?.length)
      return knownPercent(storyCoverage(tokens, k, storyTargets.map((x) => x.lemma)));
    return knownPercent(view.coverage);
  }, [view, k, tokens, storyTargets]);
  const words = useMemo(() => wordCount(tokens), [tokens]);
  const minutes = Math.round(text.read_ms / 60_000);

  // The tapped word stays in sight above its sheet (the sheet covers the lower part).
  const held = selection
    ? `[data-t="${selection.first}"]`
    : openSentence !== null
      ? `#reader-s-${openSentence}`
      : null;
  useEffect(() => {
    if (!held) return;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(held);
      if (!el) return;
      const r = el.getBoundingClientRect();
      // The sentence view is the taller of the two.
      if (r.bottom > window.innerHeight * (inSentence ? 0.27 : 0.42))
        window.scrollBy({ top: r.top - Math.max(topBar() + 16, window.innerHeight * (inSentence ? 0.12 : 0.22)) });
    });
    return () => cancelAnimationFrame(id);
  }, [held, inSentence]);

  const toggleListen = () => {
    if (listen.current !== null) return listen.stop();
    const from =
      shown ?? sentenceAt(tokens, visibleOffset(tokens) ?? offset.current);
    if (!listen.start(from)) toast({ title: t('reader.listen.noVoice'), tone: 'danger' });
  };

  const finish = async (done: boolean) => {
    listen.stop();
    try {
      await setTextFinished(text.id, done);
      if (!done) {
        offset.current = 0;
        window.scrollTo({ top: 0 });
      }
    } catch (e) {
      void logError(e, 'reader.finish');
    }
  };
  const feedback = async (f: TextFeedback) => {
    try {
      await setTextFeedback(text.id, text.feedback === f ? null : f);
    } catch (e) {
      void logError(e, 'reader.feedback');
    }
  };

  const listening = listen.current !== null;
  return (
    <>
      <TopBar
        note={
          topNote && (
            <AnalysisNote
              state={topNote}
              sending={own}
              progress={missing > 0 ? progress : undefined}
              onAsk={askText}
            />
          )
        }
      >
        <DropdownMenu
          label={t('reader.more')}
          trigger={
            <IconButton
              icon="more"
              label={t('reader.more')}
              tooltip={false}
              data-testid="reader-more"
            />
          }
          items={[
            ...(toAdd.length > 0
              ? [{ label: t('reader.summary.cta'), onSelect: () => setNewWordsOpen(true) }]
              : []),
            { label: t('reader.top.legend'), onSelect: () => setLegendOpen(true) },
            { label: t('reader.options.open'), onSelect: () => setOptionsOpen(true) },
          ]}
        />
        <IconButton
          icon={listening ? 'pause' : 'speaker'}
          variant={listening ? 'primary' : 'secondary'}
          label={listening ? t('reader.listen.stop') : t('reader.listen.start')}
          tooltip={false}
          onClick={toggleListen}
          aria-pressed={listening}
          data-testid="reader-listen"
        />
        <div className="ml-1 flex flex-wrap justify-end gap-1.5">
          <TopSwitch
            on={prefs.colours}
            label={t('reader.top.colours')}
            onToggle={toggleColours}
            testId="reader-colours"
          />
          <TopSwitch
            on={turkish}
            label={t('reader.top.turkish')}
            onToggle={toggleTurkish}
            testId="reader-turkish"
          />
        </div>
      </TopBar>

      <KeepPlace
        stamp={`${turkish}|${coloured}|${topNote ?? ''}|${turkish || coloured ? missing : ''}|${prefs.size}`}
        find={holdSentence}
      />
      <article
        className={cn(
          // KeepPlace holds the place itself; the browser's own anchoring would move it twice.
          'mx-auto max-w-(--page-reading) px-7 pt-5 [overflow-anchor:none] sm:px-6 sm:pt-10',
          shown !== null ? 'pb-[72dvh]' : 'pb-[max(3rem,env(safe-area-inset-bottom))]',
        )}
      >
        <h1
          lang={titleTr ? 'tr' : 'en'}
          className={cn(
            'font-serif font-normal text-balance text-ink [overflow-wrap:anywhere]',
            // A long article headline takes the smaller size, so it stays two or three lines.
            (titleTr ?? text.title).length > 40 ? 'text-sheet' : 'text-page',
          )}
        >
          {titleTr ?? text.title}
        </h1>
        <p className="mt-3 mb-7 text-ui text-fg-muted">
          {t('reader.words', { count: words })}
          {coverage !== null && (
            <>
              <span aria-hidden="true"> · </span>
              <span data-testid="reader-coverage">
                {t(storyTargets?.length ? 'reader.coverageStory' : 'reader.coverage', {
                  pct: coverage,
                  suffix: possessiveAccusativeSuffix(coverage),
                })}
              </span>
            </>
          )}
        </p>

        {highlight && !turkish && !coloured && <FirstLegend />}

        {text.story && <StoryGlossary story={text.story} />}

        {!text.body.trim() ? (
          <p className="text-body text-fg-muted">{t('reader.emptyBody')}</p>
        ) : turkish ? (
          <TurkishBody
            text={tokens}
            sentences={sentences}
            analysed={analysed}
            coloured={coloured}
            open={openSentence}
            speaking={listen.current}
            onSentence={onSentence}
            fontScale={TEXT_SCALE[prefs.size]}
          />
        ) : (
          <ReaderBody
            body={text.body}
            text={tokens}
            view={view}
            highlight={highlight}
            selection={selection}
            speaking={listen.current}
            fontScale={TEXT_SCALE[prefs.size]}
            onWord={onWord}
            targets={targets}
            coloured={coloured ? analysed : null}
            marked={inSentence ? shown : null}
          />
        )}

        {text.story && <StoryEnd story={text.story} />}

        <footer className="mt-14 flex flex-col gap-8">
          {finished && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-body font-semibold text-fg">
                  {t('reader.finished.title')}
                </h2>
                {minutes > 0 && (
                  <p className="text-ui text-fg-muted">
                    {t('reader.readMinutes', { count: minutes })}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  <p className="text-body font-medium text-fg">{t('reader.feedback.question')}</p>
                  <p className="text-meta text-fg-muted">{t('reader.feedback.optional')}</p>
                </div>
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label={t('reader.feedback.question')}
                >
                  {TEXT_FEEDBACKS.map((f) => (
                    <Chip key={f} selected={text.feedback === f} onClick={() => void feedback(f)}>
                      {t(`reader.feedback.${f}`)}
                    </Chip>
                  ))}
                </div>
                {text.feedback && (
                  <p role="status" className="text-meta text-fg-muted">
                    {t(
                      text.feedback === 'ok' ? 'reader.feedback.thanksOk' : 'reader.feedback.thanks',
                    )}
                  </p>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            {newWords && newWords.length > 0 && (
              <section
                aria-labelledby="reader-summary"
                className="flex flex-col gap-4"
                data-testid="reader-summary"
              >
                <h2 id="reader-summary" className="text-body font-normal text-fg-muted">
                  {addedCount > 0
                    ? t('reader.summary.line', {
                        count: newWords.length,
                        added: addedCount,
                        suffix: possessiveAccusativeSuffix(addedCount),
                      })
                    : t('reader.summary.lineNone', { count: newWords.length })}
                </h2>
                {toAdd.length > 0 ? (
                  <Button
                    size="lg"
                    fullWidth
                    wrap
                    variant={finished ? 'primary' : 'secondary'}
                    onClick={() => setNewWordsOpen(true)}
                    data-testid="reader-new-words-open"
                  >
                    {t('reader.summary.cta')}
                  </Button>
                ) : (
                  <Link
                    to="/study"
                    className={buttonClasses({
                      variant: finished ? 'primary' : 'secondary',
                      size: 'lg',
                      fullWidth: true,
                      wrap: true,
                    })}
                    data-testid="reader-study-new"
                  >
                    {t('reader.summary.study')}
                  </Link>
                )}
              </section>
            )}
            {finished ? (
              <Button variant="ghost" size="lg" fullWidth onClick={() => void finish(false)}>
                {t('reader.finished.again')}
              </Button>
            ) : (
              <Button
                size="lg"
                fullWidth
                onClick={() => void finish(true)}
                data-testid="reader-finish"
              >
                {t('reader.finished.cta')}
              </Button>
            )}
          </div>
        </footer>
      </article>

      <WordSheet
        pick={pick}
        view={prefs.view}
        onView={(next) => {
          setPrefs({ view: next });
          if (next === 'sentence' && shown !== null && !analysed[shown]) askSentence(shown);
        }}
        sentence={
          shown === null || (selection && !pick)
            ? null
            : {
                en: sentences[shown] ?? '',
                analysed: analysed[shown] ?? null,
                note: (
                  <AnalysisNote
                    state={noteFor({ status: run.status, own, missing: 1, coloursMissing: false }) ?? 'error'}
                    sending={own}
                    onAsk={() => askSentence(shown)}
                  />
                ),
              }
        }
        glosses={textGlosses}
        voice={voice}
        alwaysGuess={alwaysGuess}
        onClose={closeSheet}
        onExtend={extend}
        onListenHere={() => {
          if (!selection) return;
          const from = tokens.tokens[selection.first]!.sentence;
          setSelection(null);
          if (!listen.start(from)) toast({ title: t('reader.listen.noVoice'), tone: 'danger' });
        }}
      />

      <NewWordsSheet
        open={newWordsOpen}
        onOpenChange={setNewWordsOpen}
        words={toAdd}
        glosses={textGlosses}
      />

      <Sheet open={legendOpen} onOpenChange={setLegendOpen} title={t('reader.top.legend')}>
        <div className="flex flex-col gap-5 pb-1">
          <p className="text-body text-fg">{t('reader.colours.intro')}</p>
          <PartLegend />
          <p className="text-meta text-fg-muted">{t('reader.colours.later')}</p>
          <Button size="lg" fullWidth onClick={() => setLegendOpen(false)}>
            {t('reader.colours.ok')}
          </Button>
        </div>
      </Sheet>

      <Sheet open={optionsOpen} onOpenChange={setOptionsOpen} title={t('reader.options.title')}>
        <div className="flex flex-col gap-6 pb-1">
          <div className="flex flex-col gap-5">
            <TextSizePicker value={prefs.size} onChange={(size) => setPrefs({ size })} />
            <ThemePicker />
            <ListenSpeedPicker value={prefs.rate} onChange={(rate) => setPrefs({ rate })} />
          </div>
          <div className="flex flex-col gap-4 pt-2">
            <HighlightSwitch />
            {highlight && (
              <Legend />
            )}
            <AlwaysGuessSwitch />
          </div>
          <div className="pt-2">
            <DifficultyPicker />
          </div>
        </div>
      </Sheet>
    </>
  );
}

/**
 * The colour legend, once (the first time a coloured text opens on this device); it can be
 * closed, and stays in Okuma ayarları.
 */
function FirstLegend() {
  const { t } = useTranslation();
  const seen = useLiveQuery(() => readerLegendSeen(), []);
  // Decided once per opening (shown when it was unseen) and recorded as seen right away.
  const [unseen, setUnseen] = useState<boolean | null>(null);
  if (unseen === null && seen !== undefined) setUnseen(!seen);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (unseen)
      void markReaderLegendSeen().catch((e: unknown) => void logError(e, 'reader.legend'));
  }, [unseen]);
  if (!unseen || closed) return null;
  return (
    <Card
      as="section"
      aria-labelledby="reader-legend"
      className="mb-8 flex flex-col gap-3"
      data-testid="reader-legend"
    >
      <div className="-mt-1 -mr-2 flex items-center justify-between gap-2">
        <h2 id="reader-legend" className="text-body font-semibold text-fg">
          {t('reader.legend.title')}
        </h2>
        <IconButton
          icon="x"
          size="sm"
          label={t('reader.legend.close')}
          tooltip={false}
          onClick={() => setClosed(true)}
        />
      </div>
      <Legend />
      <p className="text-meta text-fg-muted">{t('reader.legend.later')}</p>
    </Card>
  );
}

function Legend() {
  const { t } = useTranslation();
  const items = [
    ['new', MARK_CLASS.new],
    ['learning', MARK_CLASS.learning],
    ['consolidating', MARK_CLASS.consolidating],
    ['known', MARK_CLASS.plain],
  ] as const;
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map(([key, cls]) => (
        <li key={key} className="flex flex-wrap items-center gap-x-3 text-meta text-fg-muted">
          <span className="w-18 shrink-0 pl-1">
            <span lang="en" className={cn('font-serif text-title text-ink', cls)}>
              {t('reader.legend.sample')}
            </span>
          </span>
          <span className="min-w-[min(100%,10rem)] flex-1">{t(`reader.legend.${key}`)}</span>
        </li>
      ))}
    </ul>
  );
}
