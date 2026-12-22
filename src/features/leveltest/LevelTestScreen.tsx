// Level test screen (/level-test, immersive): intro → yes/no words with made-up words and a few
// meaning questions → result. Works offline: the question bank is a lazy chunk that the PWA
// precaches, and everything is saved locally first (level_tests syncs later).
// Keyboard: 1 / ← Bilmiyorum, 2 / → Biliyorum, Backspace undo; meaning questions 1–4, 0.
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { countOutsideWords, getKnownTermKeys, getSettings, logError, saveLevelTest } from '@/data';
import {
  type Answer,
  answeredCount,
  createTest,
  currentQuestion,
  type LevelTestBank,
  MAX_QUESTIONS,
  progress,
  answerQuestion,
  scoreTest,
  type TestState,
} from '@/domain/levelTest';
import type { CefrLevel } from '@/domain/types';
import { requestSync } from '@/sync';
import { StudyClose } from '@/features/review/CloseRow';
import { Button, cn, Icon, Kbd, ProgressBar, Skeleton, Spinner, toast } from '@/ui';
import { LevelResult, type LevelTestOutcome } from './LevelResult';

const loadBank = () =>
  import('../../../data/level-test/bank.json').then((m) => m.default as unknown as LevelTestBank);

const KEY_SCOPE_IGNORE =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]';

type Phase =
  | { kind: 'intro' }
  | { kind: 'test'; state: TestState; history: TestState[]; startedAt: number }
  | { kind: 'saving' }
  | { kind: 'result'; outcome: LevelTestOutcome };

/** React Router keeps the history index in history.state: false when the test was opened directly. */
const canGoBack = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

/** A fresh test for every navigation ("Testi yeniden çöz" to the same URL too). */
export function LevelTestRoute() {
  const location = useLocation();
  return <LevelTestScreen key={location.key} />;
}

export function LevelTestScreen() {
  const { t } = useTranslation();
  const [bank, setBank] = useState<LevelTestBank | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' });
  const settings = useLiveQuery(() => getSettings(), []);
  // From the onboarding (v0.5.3 A7): its own "Teste başla" was the start; no second intro.
  const [params] = useSearchParams();
  const fromOnboarding = params.get('from') === 'onboarding';

  useEffect(() => {
    let live = true;
    loadBank()
      .then((b) => live && setBank(b))
      .catch((e: unknown) => {
        void logError(e, 'levelTest.bank');
        if (live) setLoadFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const start = () => {
    if (!bank) return;
    // The first block is at the user's current level (B1 until measured); the test moves from there.
    const level: CefrLevel = settings?.level ?? 'B1';
    setPhase({
      kind: 'test',
      state: createTest(bank, level, randomSeed()),
      history: [],
      startedAt: Date.now(),
    });
  };

  // Opened from the onboarding: starts as soon as the question bank and the settings are there.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!fromOnboarding || autoStarted.current || !bank || !settings) return;
    autoStarted.current = true;
    start();
  });

  /** `before`: the test as it was before the last answer, to go back to if saving fails. */
  const finish = async (
    state: TestState,
    before: Extract<Phase, { kind: 'test' }>,
    from: CefrLevel,
  ) => {
    const { startedAt } = before;
    setPhase({ kind: 'saving' });
    try {
      const extra = await countOutsideWords();
      const result = scoreTest(state.items, bank!.band_sizes, extra);
      // Nobody set a level yet (not a test, not the user): this is the learner's first level.
      const firstTest = (await getSettings()).level_source === 'default';
      await saveLevelTest({
        items: state.items,
        level: result.level,
        ratios: result.ratios,
        reliable: result.reliable,
        falseAlarm: result.falseAlarm,
        vocabEstimate: result.vocabEstimate,
        bankVersion: state.bankVersion,
        durationMs: Date.now() - startedAt,
      });
      requestSync(0);
      const known = result.reliable ? await getKnownTermKeys() : new Set<string>();
      const marked = state.items.filter(
        (i) => !i.pseudo && i.answer === 'yes' && i.mc_ok !== false && known.has(i.w),
      ).length;
      setPhase({
        kind: 'result',
        outcome: {
          result,
          from,
          firstTest,
          marked,
          questions: answeredCount(state),
          durationMs: Date.now() - startedAt,
        },
      });
    } catch (e) {
      void logError(e, 'levelTest.save');
      toast({ title: t('levelTest.saveFailed'), tone: 'danger' });
      setPhase(before);
    }
  };

  const answer = (a: Answer) => {
    if (phase.kind !== 'test' || !bank) return;
    const next = answerQuestion(bank, phase.state, a);
    if (next === phase.state) return;
    if (next.done) {
      void finish(next, phase, settings?.level ?? 'B1');
      return;
    }
    setPhase({ ...phase, state: next, history: [...phase.history, phase.state].slice(-20) });
  };

  const undo = () => {
    if (phase.kind !== 'test' || phase.history.length === 0) return;
    const prev = phase.history[phase.history.length - 1]!;
    setPhase({ ...phase, state: prev, history: phase.history.slice(0, -1) });
  };

  if (phase.kind === 'result') {
    return (
      <Frame>
        <LevelResult outcome={phase.outcome} />
      </Frame>
    );
  }

  if (phase.kind === 'saving') {
    return (
      <Frame>
        <div
          className="flex flex-1 flex-col items-center justify-center gap-4 text-fg-muted"
          role="status"
        >
          <Spinner />
          <p>{t('levelTest.saving')}</p>
        </div>
      </Frame>
    );
  }

  if (phase.kind === 'intro') {
    if (fromOnboarding && !loadFailed) {
      return (
        <Frame>
          <Skeleton className="h-60 w-full" />
        </Frame>
      );
    }
    return (
      <Frame>
        <Intro ready={!!bank} failed={loadFailed} onStart={start} />
      </Frame>
    );
  }

  return (
    <Frame progress={<TestProgress state={phase.state} />}>
      <TestView
        state={phase.state}
        canUndo={phase.history.length > 0}
        onAnswer={answer}
        onUndo={undo}
      />
    </Frame>
  );
}

function Intro({
  ready,
  failed,
  onStart,
}: {
  ready: boolean;
  failed: boolean;
  onStart: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const points = [
    t('levelTest.introPoint1'),
    t('levelTest.introPoint2'),
    t('levelTest.introPoint3'),
    t('levelTest.introPoint4'),
  ];
  return (
    <div className="flex flex-1 flex-col pt-10 md:pt-16">
      <div className="flex flex-col gap-4 px-2">
        <h2 className="font-serif text-page font-normal text-ink wrap-break-word md:text-page-lg">
          {t('levelTest.introTitle')}
        </h2>
        <p className="text-lead text-fg-muted">{t('levelTest.introBody')}</p>
        <ul className="mt-2 flex flex-col gap-3 text-body text-fg">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
      {failed && (
        <p role="alert" className="mt-6 px-2 text-ui text-danger-text">
          {t('levelTest.loadFailed')}
        </p>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-10 md:mt-0">
        <Button
          size="lg"
          fullWidth
          onClick={onStart}
          disabled={!ready}
          aria-busy={!ready && !failed}
        >
          {t('levelTest.start')}
        </Button>
        <Button
          variant="ghost"
          fullWidth
          onClick={() => void (canGoBack() ? navigate(-1) : navigate('/'))}
        >
          {t('levelTest.notNow')}
        </Button>
      </div>
    </div>
  );
}

function TestView({
  state,
  canUndo,
  onAnswer,
  onUndo,
}: {
  state: TestState;
  canUndo: boolean;
  onAnswer: (a: Answer) => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const q = currentQuestion(state);
  const handlers = useRef({ onAnswer, onUndo, q });
  useLayoutEffect(() => {
    handlers.current = { onAnswer, onUndo, q };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(KEY_SCOPE_IGNORE)) return;
      const { onAnswer, onUndo, q } = handlers.current;
      if (!q) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        onUndo();
        return;
      }
      if (q.kind === 'word') {
        if (e.key === '1' || e.key === 'ArrowLeft') onAnswer({ kind: 'word', known: false });
        else if (e.key === '2' || e.key === 'ArrowRight') onAnswer({ kind: 'word', known: true });
        else return;
        e.preventDefault();
      } else {
        const n = Number(e.key);
        if (e.key === '0') onAnswer({ kind: 'meaning', choice: -1 });
        else if (n >= 1 && n <= q.options.length) onAnswer({ kind: 'meaning', choice: n - 1 });
        else return;
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!q) {
    return <Skeleton className="h-60 w-full" />;
  }
  const step = `${state.items.length}:${q.kind}`;

  return (
    <>
      <div
        key={step}
        className="flex min-h-[min(40dvh,20rem)] flex-1 flex-col items-center justify-center gap-4 px-2 py-8 text-center motion-safe:animate-fade-in md:flex-none md:py-20"
        data-testid="level-question"
        data-kind={q.kind}
        data-step={step}
      >
        <p className="text-ui text-fg-muted">
          {q.kind === 'word' ? t('levelTest.question') : t('levelTest.meaningQuestion')}
        </p>
        <p
          lang="en"
          className="max-w-full font-serif text-[clamp(2.25rem,11vw,3.25rem)] leading-tight font-normal text-ink wrap-anywhere"
          data-testid="level-word"
        >
          {q.w}
        </p>
      </div>

      <div className="pt-6 pb-1">
        {q.kind === 'word' ? (
          <div role="group" aria-label={t('levelTest.question')} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3">
            <AnswerButton
              tone="no"
              shortcut="1"
              onClick={() => onAnswer({ kind: 'word', known: false })}
            >
              {t('levelTest.unknown')}
            </AnswerButton>
            <AnswerButton
              tone="yes"
              shortcut="2"
              onClick={() => onAnswer({ kind: 'word', known: true })}
            >
              {t('levelTest.known')}
            </AnswerButton>
          </div>
        ) : (
          <div
            role="group"
            aria-label={t('levelTest.meaningGroup', { word: q.w })}
            className="flex flex-col gap-2"
          >
            {q.options.map((o, i) => (
              <button
                key={o}
                type="button"
                onClick={() => onAnswer({ kind: 'meaning', choice: i })}
                className="relative flex min-h-15 items-center gap-3 rounded-inner bg-field px-5 py-3 text-left text-body text-fg transition-[background-color,transform] duration-(--duration-micro) ease-standard hover:bg-field-hover motion-safe:active:scale-[0.99]"
              >
                <span aria-hidden="true" className="hidden md:pointer-fine:inline-flex">
                  <Kbd size="sm">{i + 1}</Kbd>
                </span>
                <span lang="tr">{o}</span>
              </button>
            ))}
            <Button
              variant="ghost"
              fullWidth
              onClick={() => onAnswer({ kind: 'meaning', choice: -1 })}
            >
              {t('levelTest.meaningUnsure')}
            </Button>
          </div>
        )}
        <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={onUndo} disabled={!canUndo} className="-ml-3">
            <Icon name="undo" size={16} />
            {t('levelTest.undo')}
          </Button>
          <p className="hidden text-caption text-fg-subtle md:pointer-fine:block">
            {q.kind === 'word' ? t('levelTest.keysWord') : t('levelTest.keysMeaning')}
          </p>
        </div>
      </div>
    </>
  );
}

function AnswerButton({
  tone,
  shortcut,
  onClick,
  children,
}: {
  tone: 'yes' | 'no';
  shortcut: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex min-h-15 items-center justify-center rounded-full px-4 text-lead font-semibold select-none',
        'transition-[background-color,transform] duration-(--duration-micro) ease-standard motion-safe:active:scale-[0.97]',
        tone === 'yes'
          ? 'bg-accent text-accent-fg hover:bg-accent-hover'
          : 'bg-field text-fg hover:bg-field-hover',
      )}
    >
      {children}
      <span
        aria-hidden="true"
        className="absolute right-6 hidden text-meta font-normal md:pointer-fine:block"
      >
        {shortcut}
      </span>
    </button>
  );
}

/** How far the test is, beside the × as in a study session. */
function TestProgress({ state }: { state: TestState }) {
  const { t } = useTranslation();
  const done = answeredCount(state);
  return (
    <>
      <ProgressBar
        size="md"
        className="ml-1.5"
        value={Math.round(progress(state) * 100)}
        label={t('a11y.progress')}
        valueText={t('levelTest.progressOf', { done, max: MAX_QUESTIONS })}
      />
      <span aria-hidden="true" className="tabular shrink-0 pl-1.5 text-ui text-fg-muted">
        {t('levelTest.counter', { done, max: MAX_QUESTIONS })}
      </span>
    </>
  );
}

function Frame({ progress, children }: { progress?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="safe-top mx-auto flex min-h-dvh w-full max-w-(--page-reading) flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      <h1 className="sr-only">{t('levelTest.title')}</h1>
      <div className="sticky top-0 z-10 flex min-h-14 items-center gap-2 bg-canvas">
        <StudyClose />
        {progress}
      </div>
      {children}
    </div>
  );
}
