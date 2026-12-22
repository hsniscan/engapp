// Review session state. Card switches are optimistic: the next card's view is prefetched
// and shown at once, while the answer is written and the queue is rebuilt in the background
// (serialised through one promise chain). The rebuild is how learning cards that fall due
// again during the session re-enter the queue.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionError,
  answerCard,
  forgetPace,
  getCardView,
  getMixedStudyQueue,
  getSettings,
  getStreakSummary,
  getStudyQueue,
  leechAfterAnswer,
  logError,
  recordPace,
  rememberPostponed,
  setSuspended,
  undoAnswer,
  type CardView,
} from '@/data';
import { asksConfusion } from '@/domain/confusables';
import type { QueueItem, QueueKind, QueueMode } from '@/domain/queue';
import type { StudyMode } from '@/domain/studyMode';
import { sessionCards } from '@/domain/studyOptions';
import { type ActionVia, isStrayTap } from '@/domain/tapGuard';
import { type AnswerMode, Rating, type Id, type RatingValue } from '@/domain/types';
import type { LeechNotice } from '@/features/leech';
import { isInterrupted, watchInterruptions } from './interruptions';

export const MAX_ANSWER_MS = 60_000;

/** v0.5 İP10: keep the new cards the interference guard held back for a later day. */
function carryPostponed(postponed: readonly Id[]): void {
  if (postponed.length) void rememberPostponed(postponed).catch((e: unknown) => void logError(e, 'review:carry'));
}

export interface CurrentCard {
  view: CardView;
  kind: QueueKind;
}

export interface SessionAnswer {
  cardId: Id;
  kind: QueueKind;
  rating: RatingValue;
  durationMs: number;
  /** Set once the write has finished. */
  logId: Id | null;
  view: CardView;
  /** v0.5.3: how the answer was given (choice / typed / flip). */
  answerMode?: AnswerMode;
}

export type SessionPhase = 'loading' | 'card' | 'waiting' | 'done';

export interface SessionState {
  phase: SessionPhase;
  current: CurrentCard | null;
  flipped: boolean;
  /**
   * v0.5.3 (ADR 0071): ms from showing the card to showing its answer (the check, the pick or
   * the flip), for the pace (B6, ADR 0092); null before the flip, and after it when the card has
   * no pace: the learner was interrupted, or had seen the card before (undo).
   */
  revealMs: number | null;
  /** How the answer side was reached: picked from choices, typed and checked, or flipped. */
  answerMode: AnswerMode | null;
  /** Answers in this session (undone ones removed). */
  answered: number;
  /** Cards left, including the one on screen. */
  remaining: number;
  /**
   * Progress in cards, not answers (ADR 0055): `cardsTotal` is the cards answered plus the
   * cards still to come (it grows only when a card really joins later, ADR 0086), `cardsDone`
   * the cards answered at least once, and
   * `repeatsLeft` the answered cards that come back for another learning step.
   */
  cardsTotal: number;
  cardsDone: number;
  repeatsLeft: number;
  canUndo: boolean;
  /**
   * After an "Again" answer (v0.3 İP6): the leech flag when this answer was the card's 6th
   * lapse, else the optional "mixed it up with another word?" prompt. Cleared by the next
   * answer and by undo.
   */
  notice: LeechNotice | null;
}

export interface SessionStart {
  todayActive: boolean;
  streak: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** A card the session can show. Picture cards of older versions never are (decision 0091). */
export function canShow(view: CardView | null | undefined): boolean {
  if (!view || view.card.deleted_at !== null || view.card.suspended) return false;
  return view.card.card_type !== 'image';
}

/**
 * The session's queue. A normal session without a study mode is "Karışık çalış": the four
 * modes' own queues together (data getMixedStudyQueue, ADR 0055). 'ahead' stays one queue of
 * every type.
 */
function loadQueue(
  mode: QueueMode,
  studyMode: StudyMode | undefined,
  deckId: Id | undefined,
  session?: { reviews: number; new: number },
  deck?: DeckSessionOptions,
) {
  const base = {
    ...(session ? { session } : {}),
    ...(deckId ? { deckId } : {}),
    ...(deckId && deck?.newCount !== undefined ? { deckNew: deck.newCount } : {}),
    ...(deckId && deck?.seed !== undefined ? { deckSeed: deck.seed } : {}),
  };
  if (mode === 'normal' && !studyMode) return getMixedStudyQueue(base);
  return getStudyQueue({ ...base, mode, ...(studyMode ? { studyMode } : {}) });
}

/** A deck session's size and shuffle (Desteler → "Çalış", ADR 0080). */
export interface DeckSessionOptions {
  /** New words this session brings ("&new=10"). */
  newCount?: number;
  /** Shuffle seed of its new words ("&seed=…"). */
  seed?: number;
}

/** `studyMode` absent: the mixed queue of every card type ("Karışık çalış", review ahead). */
export function useReviewSession(
  mode: QueueMode = 'normal',
  studyMode?: StudyMode,
  deckId?: Id,
  deckNew?: number,
  deckSeed?: number,
) {
  const [state, setState] = useState<SessionState>({
    phase: 'loading',
    current: null,
    flipped: false,
    revealMs: null,
    answerMode: null,
    answered: 0,
    remaining: 0,
    cardsTotal: 0,
    cardsDone: 0,
    repeatsLeft: 0,
    canUndo: false,
    notice: null,
  });
  const [start, setStart] = useState<SessionStart | null>(null);

  // Source of truth for event handlers; `state` mirrors it for rendering.
  const stateRef = useRef(state);
  const upcoming = useRef<QueueItem[]>([]);
  const views = useRef(new Map<Id, CardView | null>());
  const pendingViews = useRef(new Map<Id, Promise<CardView | null>>());
  const chain = useRef<Promise<void>>(Promise.resolve());
  const seq = useRef(0);
  const counts = useRef({ reviews: 0, new: 0 });
  const answers = useRef<SessionAnswer[]>([]);
  const shownAt = useRef(now());
  const revealedAt = useRef(0);
  /** The card on screen has no pace (see SessionState.revealMs). */
  const noPace = useRef(false);
  /** Cards the learner saw before an undo: their next showing says nothing about recall. */
  const seen = useRef(new Set<Id>());
  const alive = useRef(true);
  /**
   * v0.5.2 "Oturum uzunluğu" (settings.study_options.session_cards): the session takes at most
   * this many cards (their learning steps included); null = the whole queue.
   */
  const sessionCap = useRef<number | null>(null);
  const chosen = useRef(new Set<Id>());
  const capItems = useCallback(<T extends { card_id: Id }>(items: T[]): T[] => {
    const limit = sessionCap.current;
    if (limit === null) return items;
    const out: T[] = [];
    for (const i of items) {
      if (chosen.current.has(i.card_id)) out.push(i);
      else if (chosen.current.size < limit) {
        chosen.current.add(i.card_id);
        out.push(i);
      }
    }
    return out;
  }, []);

  const patch = useCallback((p: Partial<SessionState>) => {
    if (!alive.current) return;
    const merged = { ...stateRef.current, ...p };
    const pending = new Set(upcoming.current.map((i) => i.card_id));
    if (merged.current) pending.add(merged.current.view.card.id);
    const answeredIds = new Set(answers.current.map((a) => a.cardId));
    // The total is the cards answered plus the cards still to come, not every card the queue
    // ever held: a new card the queue swapped for another after an answer (the smart order's
    // mix and interference guard) used to stay counted, so 0/37 became 1/38 (2026-11-26, 3.8).
    let cardsTotal = answeredIds.size;
    let repeatsLeft = 0;
    for (const id of pending) {
      if (answeredIds.has(id)) repeatsLeft++;
      else cardsTotal++;
    }
    const next = {
      ...merged,
      cardsTotal,
      cardsDone: answeredIds.size,
      repeatsLeft,
    };
    stateRef.current = next;
    setState(next);
  }, []);

  const loadView = useCallback((id: Id): Promise<CardView | null> => {
    if (views.current.has(id)) return Promise.resolve(views.current.get(id)!);
    let p = pendingViews.current.get(id);
    if (!p) {
      p = getCardView(id)
        .catch((e: unknown) => {
          void logError(e, 'review:getCardView');
          return null;
        })
        .then((v) => {
          pendingViews.current.delete(id);
          views.current.set(id, v);
          return v;
        });
      pendingViews.current.set(id, p);
    }
    return p;
  }, []);

  const forget = useCallback((id: Id) => {
    views.current.delete(id);
    pendingViews.current.delete(id);
  }, []);

  const prefetch = useCallback(() => {
    const next = upcoming.current[0];
    if (next) void loadView(next.card_id);
  }, [loadView]);

  const remainingCount = (current: CurrentCard | null) =>
    upcoming.current.length + (current ? 1 : 0);

  /** The clock of a card starts when it is put on screen. */
  const startClock = useCallback((cardId: Id) => {
    shownAt.current = now();
    noPace.current = seen.current.has(cardId) || isInterrupted();
  }, []);
  useEffect(
    () =>
      watchInterruptions(() => {
        if (!stateRef.current.flipped) noPace.current = true;
      }),
    [],
  );

  const show = useCallback(
    (current: CurrentCard) => {
      startClock(current.view.card.id);
      patch({
        phase: 'card',
        current,
        flipped: false,
        revealMs: null,
        answerMode: null,
        remaining: remainingCount(current),
      });
      prefetch();
    },
    [patch, prefetch, startClock],
  );

  /** Show the next usable card from `upcoming`; returns false when none is left. */
  const advance = useCallback(async (): Promise<boolean> => {
    while (upcoming.current.length) {
      const item = upcoming.current.shift()!;
      const cached = views.current.get(item.card_id);
      const view = cached !== undefined ? cached : await loadView(item.card_id);
      if (!view || !canShow(view)) continue;
      show({ view, kind: item.kind });
      return true;
    }
    return false;
  }, [loadView, show]);

  const finish = useCallback(() => {
    patch({ phase: 'done', current: null, flipped: false, remaining: 0 });
  }, [patch]);

  /** Rebuild the queue; applied only if nothing newer happened in the meantime. */
  const rebuild = useCallback(
    async (mySeq: number) => {
      const q = await loadQueue(mode, studyMode, deckId, { ...counts.current }, { newCount: deckNew, seed: deckSeed });
      carryPostponed(q.postponed);
      if (mySeq !== seq.current || !alive.current) return;
      const currentId = stateRef.current.current?.view.card.id;
      upcoming.current = capItems(q.items)
        .filter((i) => i.card_id !== currentId)
        .map(({ card_id, note_id, kind }) => ({ card_id, note_id, kind }));
      const s = stateRef.current;
      if (s.phase === 'waiting') {
        if (!(await advance())) finish();
      } else {
        patch({ remaining: remainingCount(s.current) });
        prefetch();
      }
    },
    [advance, finish, patch, prefetch, capItems, mode, studyMode, deckId, deckNew, deckSeed],
  );

  const enqueue = useCallback((job: () => Promise<void>) => {
    chain.current = chain.current.then(job).catch((e: unknown) => {
      void logError(e, 'review:session');
    });
    return chain.current;
  }, []);

  // Initial load.
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    void (async () => {
      const [q, streak, settings] = await Promise.all([
        loadQueue(mode, studyMode, deckId, undefined, { newCount: deckNew, seed: deckSeed }),
        getStreakSummary(),
        getSettings(),
      ]);
      carryPostponed(q.postponed);
      if (cancelled) return;
      setStart({ todayActive: streak.todayActive, streak: streak.currentStreak });
      chosen.current.clear();
      sessionCap.current = sessionCards(settings);
      upcoming.current = capItems(q.items).map(({ card_id, note_id, kind }) => ({ card_id, note_id, kind }));
      if (!(await advance()) && !cancelled) finish();
    })();
    return () => {
      cancelled = true;
      alive.current = false;
    };
  }, [advance, finish, capItems, mode, studyMode, deckId, deckNew, deckSeed]);

  /**
   * Show the answer side; `mode` says how it was reached (default: a self-rated flip). False
   * when nothing happened: a stray tap meant for the card before (domain/tapGuard.ts).
   */
  const flip = useCallback(
    (mode: AnswerMode = 'flip', via: ActionVia = 'tap'): boolean => {
      const s = stateRef.current;
      const at = now();
      if (s.phase !== 'card' || s.flipped || isStrayTap(via, at, shownAt.current)) return false;
      revealedAt.current = at;
      const revealMs = noPace.current ? null : Math.max(0, Math.round(at - shownAt.current));
      patch({ flipped: true, revealMs, answerMode: mode });
      return true;
    },
    [patch],
  );

  /** Store the answer and go on; false when it was a stray tap meant for "Cevabı göster". */
  const answer = useCallback(
    (rating: RatingValue, via: ActionVia = 'tap'): boolean => {
      const s = stateRef.current;
      if (s.phase !== 'card' || !s.flipped || !s.current) return false;
      if (isStrayTap(via, now(), revealedAt.current)) return false;
      const { revealMs } = s;
      const { kind } = s.current;
      const answerMode: AnswerMode = s.answerMode ?? 'flip';
      // A pick from choices never reaches Öğrenildi (B2): the summary reads its own previews.
      const view =
        answerMode === 'choice' && s.current.view.previewsChoice
          ? { ...s.current.view, previews: s.current.view.previewsChoice }
          : s.current.view;
      const entry: SessionAnswer = {
        cardId: view.card.id,
        kind,
        rating,
        durationMs: Math.min(MAX_ANSWER_MS, Math.max(0, Math.round(now() - shownAt.current))),
        logId: null,
        view,
        answerMode,
      };
      answers.current.push(entry);
      if (kind === 'review') counts.current.reviews++;
      else if (kind === 'new') counts.current.new++;
      const mySeq = ++seq.current;
      forget(entry.cardId);
      seen.current.delete(entry.cardId);
      if (stateRef.current.notice) patch({ notice: null });

      void enqueue(async () => {
        try {
          const res = await answerCard({
            card_id: entry.cardId,
            rating,
            duration_ms: entry.durationMs,
            shown_sense_id: view.card.card_type === 'recognition' ? (view.sense?.id ?? null) : null,
            answer_mode: answerMode,
          });
          entry.logId = res.log.id;
          await recordPace({
            id: res.log.id,
            type: view.card.card_type,
            mode: answerMode,
            rating,
            ms: revealMs,
          }).catch((e: unknown) => void logError(e, 'review:pace'));
          if (rating === Rating.Again) {
            const leech = await leechAfterAnswer(entry.cardId, res.log.id);
            // Only while this is still the session's last answer.
            if (answers.current.at(-1) === entry && alive.current) {
              patch({
                notice: {
                  cardId: entry.cardId,
                  noteId: view.note.id,
                  term: view.note.term,
                  lapses: leech.lapses,
                  crossed: leech.crossed,
                  confusable: asksConfusion(view.note.term_type, view.card.state),
                  suspended: leech.suspended,
                  restUntil: leech.restUntil,
                },
              });
            }
          }
        } catch (e) {
          // Deleted elsewhere (another tab, sync): drop the answer and move on.
          answers.current = answers.current.filter((a) => a !== entry);
          if (!(e instanceof ActionError && (e.code === 'deleted' || e.code === 'not_found'))) {
            void logError(e, 'review:answerCard');
          }
        }
        forget(entry.cardId);
        if (alive.current)
          patch({ answered: answers.current.length, canUndo: !!answers.current.at(-1)?.logId });
        await rebuild(mySeq);
      });

      // Optimistic switch to the prefetched next card.
      const next = upcoming.current[0];
      const cached = next ? views.current.get(next.card_id) : undefined;
      if (next && cached && canShow(cached)) {
        upcoming.current.shift();
        startClock(next.card_id);
        patch({
          current: { view: cached, kind: next.kind },
          flipped: false,
          revealMs: null,
          answerMode: null,
          answered: answers.current.length,
          remaining: upcoming.current.length + 1,
          canUndo: false,
        });
        prefetch();
      } else {
        patch({
          phase: 'waiting',
          current: null,
          flipped: false,
          answered: answers.current.length,
          canUndo: false,
        });
        void enqueue(async () => {
          if (stateRef.current.phase !== 'waiting') return;
          if (!(await advance())) finish();
        });
      }
      return true;
    },
    [advance, enqueue, finish, forget, patch, prefetch, rebuild, startClock],
  );

  /** Undo the session's last answer and show that card again. */
  const undo = useCallback(async () => {
    const mySeq = ++seq.current;
    await chain.current;
    const last = answers.current.at(-1);
    if (!last?.logId) return false;
    try {
      await undoAnswer(last.logId);
      await forgetPace(last.logId).catch((e: unknown) => void logError(e, 'review:pace'));
    } catch (e) {
      void logError(e, 'review:undo');
      return false;
    }
    answers.current.pop();
    patch({ notice: null });
    if (last.kind === 'review') counts.current.reviews--;
    else if (last.kind === 'new') counts.current.new--;
    forget(last.cardId);
    const view = (await loadView(last.cardId)) ?? last.view;
    const prev = stateRef.current.current;
    seen.current.add(last.cardId);
    if (prev) seen.current.add(prev.view.card.id);
    if (prev && prev.view.card.id !== last.cardId) {
      upcoming.current.unshift({
        card_id: prev.view.card.id,
        note_id: prev.view.note.id,
        kind: prev.kind,
      });
    }
    upcoming.current = upcoming.current.filter((i) => i.card_id !== last.cardId);
    patch({ answered: answers.current.length, canUndo: false });
    show({ view, kind: last.kind });
    void enqueue(() => rebuild(mySeq));
    return true;
  }, [enqueue, forget, loadView, patch, rebuild, show]);

  /** Suspend the card on screen and move on. */
  const suspendCurrent = useCallback(async () => {
    const cur = stateRef.current.current;
    if (!cur) return null;
    const mySeq = ++seq.current;
    await chain.current;
    await setSuspended({ card_ids: [cur.view.card.id] }, true);
    forget(cur.view.card.id);
    if (!(await advance())) {
      patch({ phase: 'waiting', current: null });
      await rebuild(mySeq);
      if (stateRef.current.phase === 'waiting') finish();
    } else {
      void enqueue(() => rebuild(mySeq));
    }
    return cur.view.card.id;
  }, [advance, enqueue, finish, forget, patch, rebuild]);

  /** Bring a suspended card back into the queue (toast action). */
  const unsuspend = useCallback(
    async (cardId: Id) => {
      await setSuspended({ card_ids: [cardId] }, false);
      const mySeq = ++seq.current;
      const wasDone = stateRef.current.phase === 'done';
      if (wasDone) patch({ phase: 'waiting' });
      await enqueue(() => rebuild(mySeq));
      if (wasDone && stateRef.current.phase === 'waiting') finish();
    },
    [enqueue, finish, patch, rebuild],
  );

  /** The card on screen disappeared (deleted or suspended elsewhere): skip it. */
  const skipCurrent = useCallback(async () => {
    const cur = stateRef.current.current;
    if (!cur) return;
    forget(cur.view.card.id);
    const mySeq = ++seq.current;
    if (!(await advance())) {
      patch({ phase: 'waiting', current: null });
      await enqueue(() => rebuild(mySeq));
      if (stateRef.current.phase === 'waiting') finish();
    }
  }, [advance, enqueue, finish, forget, patch, rebuild]);

  /** Reload the view of the card on screen (after an edit), keeping the flip state. */
  const refreshCurrent = useCallback(async () => {
    const cur = stateRef.current.current;
    if (!cur) return;
    forget(cur.view.card.id);
    const view = await loadView(cur.view.card.id);
    if (view && stateRef.current.current?.view.card.id === cur.view.card.id) {
      patch({ current: { view, kind: cur.kind } });
    }
  }, [forget, loadView, patch]);

  /** Hide the after-Again line. */
  const dismissNotice = useCallback(() => patch({ notice: null }), [patch]);

  /**
   * A card was suspended outside the session's own actions (the leech sheet): skip it when it
   * is on screen, drop it from the queue otherwise.
   */
  const cardSuspended = useCallback(
    async (cardId: Id) => {
      if (stateRef.current.current?.view.card.id === cardId) {
        await skipCurrent();
        return;
      }
      forget(cardId);
      upcoming.current = upcoming.current.filter((i) => i.card_id !== cardId);
      patch({ remaining: remainingCount(stateRef.current.current) });
    },
    [forget, patch, skipCurrent],
  );

  /** Cards came back or were added (undo of a leech action): rebuild the queue. */
  const reloadQueue = useCallback(async () => {
    const mySeq = ++seq.current;
    const wasDone = stateRef.current.phase === 'done';
    if (wasDone) patch({ phase: 'waiting' });
    await enqueue(() => rebuild(mySeq));
    if (wasDone && stateRef.current.phase === 'waiting') finish();
  }, [enqueue, finish, patch, rebuild]);

  /** Resolves when every answer has been written. */
  const settled = useCallback(() => chain.current, []);
  const getAnswers = useCallback((): readonly SessionAnswer[] => answers.current, []);

  const actions = useMemo(
    () => ({
      flip,
      answer,
      undo,
      suspendCurrent,
      unsuspend,
      skipCurrent,
      refreshCurrent,
      dismissNotice,
      cardSuspended,
      reloadQueue,
      settled,
      getAnswers,
    }),
    [
      flip,
      answer,
      undo,
      suspendCurrent,
      unsuspend,
      skipCurrent,
      refreshCurrent,
      dismissNotice,
      cardSuspended,
      reloadQueue,
      settled,
      getAnswers,
    ],
  );
  return { state, start, ...actions, actions };
}
