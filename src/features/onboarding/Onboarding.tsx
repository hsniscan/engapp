// First-run onboarding (v0.5.1, ADR 0058): one guided path instead of two equal buttons.
// Welcome → a short level test (skippable) → interests → a ready deck → the first session.
// Adding words by hand stays as a quiet secondary link on every step. Shown on Bugün in place of
// the empty-state welcome, only to a brand-new user (domain/onboarding.ts).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings, logError, setMeta } from '@/data';
import { STAGE_RULE_NOTICE_KEY } from '@/data/db';
import { useAuth } from '@/features/auth/session';
import {
  nextOnboardingStep,
  ONBOARDING_STEPS,
  recommendsLevelDeck,
  type OnboardingStep,
} from '@/domain/onboarding';
import { deckWords, suggestedKey, type SuggestedSpec } from '@/domain/suggestedDecks';
import type { TopicKey } from '@/domain/topics';
import { openAddSheet } from '@/features/add/addSheetStore';
import {
  resumePendingDeckAdd,
  runDeckAdd,
  useDeckAddProgress,
} from '@/features/decks/deckAddRunner';
import { specTitle, useBankData, useWordBankDownload } from '@/features/decks/suggested';
import { flags } from '@/features/settings/platform';
import { OFFER_DISMISSED_KEY } from '@/features/leveltest/levelText';
import { saveFirstInterests, skipInterests } from '@/features/profile/actions';
import { TopicChips } from '@/features/profile/TopicChips';
import { formatNumber } from '@/features/stats/format';
import { Button, cn, ProgressBar, Skeleton, toast } from '@/ui';
import {
  finishOnboarding,
  ONBOARDING_ADDING_KEY,
  setOnboardingAdding,
  setOnboardingStep,
} from './state';

/** Where the first session starts: today's word study. */
export const FIRST_SESSION_HREF = '/study?mode=word';

export function Onboarding({ step }: { step: OnboardingStep }) {
  const { t } = useTranslation();
  useEffect(() => {
    // A new user learns the counting rule as it is: the "rule changed" note is not for them.
    void setMeta(STAGE_RULE_NOTICE_KEY, true).catch(
      (e: unknown) => void logError(e, 'onboarding.ruleNote'),
    );
  }, []);
  const index = ONBOARDING_STEPS.indexOf(step);
  const go = (s: OnboardingStep) => setOnboardingStep(s);
  const next = () => {
    const n = nextOnboardingStep(step);
    if (n) go(n);
  };
  return (
    <div className="mx-auto flex w-full max-w-(--page-reading) flex-col gap-4 px-4 pt-10 pb-10 sm:px-6 md:pt-16">
      <header className="flex min-h-6 flex-wrap items-baseline justify-between gap-x-4 px-2 text-ui text-fg-muted">
        {/* One headline per screen: the step's question. The page name stays small above it. */}
        <h1 className={cn(index > 0 && 'sr-only')}>{t('onboarding.title')}</h1>
        {index > 0 && (
          <span className="tabular" data-testid="onboarding-step">
            {t('onboarding.stepOf', { n: index, total: ONBOARDING_STEPS.length - 1 })}
          </span>
        )}
      </header>
      {step === 'welcome' && <Welcome onStart={next} />}
      {step === 'level' && <LevelStep onSkip={next} />}
      {step === 'interests' && <InterestsStep onDone={next} />}
      {step === 'deck' && <DeckStep />}
    </div>
  );
}

function ManualLink() {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => {
        finishOnboarding();
        openAddSheet();
      }}
      aria-haspopup="dialog"
      className="mx-auto mt-4 inline-flex min-h-11 items-center rounded-full px-4 text-center text-ui text-fg-muted hover:bg-hover hover:text-fg"
    >
      {t('onboarding.manual')}
    </button>
  );
}

function StepCard({
  title,
  body,
  children,
  testId,
}: {
  title: string;
  body: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <section
      aria-labelledby={`${testId}-title`}
      className="flex flex-col gap-8"
      data-testid={testId}
    >
      <div className="flex flex-col gap-3 px-2">
        <h2
          id={`${testId}-title`}
          className="font-serif text-page font-normal text-ink wrap-break-word"
        >
          {title}
        </h2>
        <p className="text-lead text-fg-muted">{body}</p>
      </div>
      {children}
    </section>
  );
}

function Welcome({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation();
  // The three steps the counter counts ("Adım 1 / 3"); the first session is where they lead.
  const steps = [
    t('onboarding.welcome.step1'),
    t('onboarding.welcome.step2'),
    t('onboarding.welcome.step3'),
  ];
  return (
    <>
      <StepCard
        testId="onboarding-welcome"
        title={t('onboarding.welcome.title')}
        body={t('onboarding.welcome.body')}
      >
        <div className="flex flex-col gap-4 px-2">
          <ol className="flex flex-col gap-3">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-4 text-body text-fg">
                <span aria-hidden="true" className="tabular w-3 shrink-0 text-fg-muted">
                  {i + 1}
                </span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
          <p className="text-body text-fg-muted" data-testid="onboarding-welcome-then">
            {t('onboarding.welcome.step4')}
          </p>
        </div>
        <Button size="lg" fullWidth onClick={onStart}>
          {t('onboarding.welcome.start')}
        </Button>
        <HaveAccount />
      </StepCard>
      <ManualLink />
    </>
  );
}

/**
 * "Zaten hesabım var · Giriş yap" (v0.5.2, B3): an existing user on a new phone signs in
 * instead of building a guest deck that would then have to be merged. The onboarding is not
 * finished here: once the account's words and interests arrive, it is no longer needed.
 */
function HaveAccount() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  if (!auth.available || auth.status === 'signed_in') return null;
  const signIn = async () => {
    setBusy(true);
    try {
      await auth.signIn();
    } catch (e) {
      void logError(e, 'onboarding.signIn');
      toast({ title: t('onboarding.welcome.signInFailed'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-ui text-fg-muted">
      {t('onboarding.welcome.haveAccount')}
      <Button
        variant="secondary"
        leadingIcon="google"
        loading={busy}
        onClick={() => void signIn()}
        data-testid="onboarding-signin"
      >
        {t('onboarding.welcome.signIn')}
      </Button>
    </p>
  );
}

function LevelStep({ onSkip }: { onSkip: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <>
      <StepCard
        testId="onboarding-level"
        title={t('onboarding.level.title')}
        body={t('onboarding.level.body')}
      >
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            fullWidth
            onClick={() => {
              // The test's "Devam" returns to Bugün: the flow goes on with interests.
              setOnboardingStep('interests');
              void navigate('/level-test?from=onboarding');
            }}
          >
            {t('onboarding.level.start')}
          </Button>
          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              void setMeta(OFFER_DISMISSED_KEY, true).catch(
                (e: unknown) => void logError(e, 'onboarding.levelSkip'),
              );
              onSkip();
            }}
          >
            {t('onboarding.level.skip')}
          </Button>
        </div>
      </StepCard>
      <ManualLink />
    </>
  );
}

function InterestsStep({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<ReadonlySet<TopicKey>>(new Set());
  const [busy, setBusy] = useState(false);
  const save = async (skip: boolean) => {
    setBusy(true);
    const ok = skip ? await skipInterests() : await saveFirstInterests([...picked]);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <>
      <StepCard
        testId="onboarding-interests"
        title={t('onboarding.interests.title')}
        body={t('onboarding.interests.body')}
      >
        <TopicChips
          labelledBy="onboarding-interests-title"
          selected={picked}
          onToggle={(topic, on) =>
            setPicked((s) => {
              const n = new Set(s);
              if (on) n.add(topic);
              else n.delete(topic);
              return n;
            })
          }
        />
        <Button
          size="lg"
          fullWidth
          wrap
          disabled={busy}
          onClick={() => void save(picked.size === 0)}
        >
          {picked.size
            ? t('onboarding.interests.save', { count: picked.size })
            : t('onboarding.interests.skip')}
        </Button>
      </StepCard>
      <ManualLink />
    </>
  );
}

function DeckStep() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { download, retry } = useWordBankDownload();
  const data = useBankData();
  // B10: a level that was never measured is not "your level".
  const measured = useLiveQuery(async () => (await getSettings()).level_source !== 'default', []);
  const specs = useMemo<SuggestedSpec[]>(
    () => [
      { kind: 'top', size: 500 },
      { kind: 'top', size: 100 },
      { kind: 'levelPos', level: data?.level ?? 'B1', pos: 'verb' },
    ],
    [data?.level],
  );
  const decks = useMemo(
    () =>
      data
        ? specs
            .map((spec) => ({ spec, words: deckWords(data.entries, spec) }))
            .filter((d) => d.words.length > 0)
        : [],
    [data, specs],
  );
  // 3.1: a measured B1+ level starts on its own verb deck; others on the 500 most used words.
  const levelDeck = specs[2]!;
  const recommended =
    recommendsLevelDeck(!!measured, data?.level) && decks.some((d) => d.spec === levelDeck)
      ? suggestedKey(levelDeck)
      : suggestedKey({ kind: 'top', size: 500 });
  const [picked, setChosen] = useState<string | null>(null);
  const chosen = picked ?? recommended;
  const progress = useDeckAddProgress();
  // A flagged add (cut short by a restart) starts at once, below.
  const [starting, setStarting] = useState(() => flags.get(ONBOARDING_ADDING_KEY) === '1');
  const adding = progress ?? (starting ? { done: 0, total: 0 } : null);

  const finish = useCallback(() => {
    finishOnboarding();
    void navigate(FIRST_SESSION_HREF);
  }, [navigate]);

  // An add cut short (the app was closed mid-add) goes on here, with its progress.
  useEffect(() => {
    if (flags.get(ONBOARDING_ADDING_KEY) !== '1') return;
    let live = true;
    void resumePendingDeckAdd()
      .then(() => live && finish())
      .catch((e: unknown) => {
        void logError(e, 'onboarding.deckResume');
        if (live) {
          setOnboardingAdding(false);
          setStarting(false);
        }
      });
    return () => {
      live = false;
    };
  }, [finish]);

  const start = async () => {
    const deck = decks.find((d) => suggestedKey(d.spec) === chosen) ?? decks[0];
    if (!deck || adding) return;
    // Kept up through the add: its first word must not swap the step for the home screen.
    setOnboardingAdding(true);
    setStarting(true);
    try {
      await runDeckAdd(deck.words, specTitle(t, deck.spec));
      finish();
    } catch (e) {
      void logError(e, 'onboarding.deck');
      toast({ title: t('deckHub.suggested.addFailed'), tone: 'danger' });
      setOnboardingAdding(false);
      setStarting(false);
    }
  };

  let body: ReactNode;
  if (adding && (!data || decks.length === 0)) {
    // Resuming before the bank list has loaded: only the progress.
    body = <AddingProgress adding={adding} />;
  } else if (!data || (data.entries.length === 0 && download === 'running')) {
    body = (
      <div aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">{t('onboarding.deck.loading')}</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  } else if (decks.length === 0) {
    body = (
      <div className="flex flex-col gap-3" data-testid="onboarding-deck-offline">
        <p className="px-2 pb-3 text-body text-fg">{t('onboarding.deck.offline')}</p>
        <Button size="lg" fullWidth onClick={retry}>
          {t('onboarding.deck.retry')}
        </Button>
        {/* Offline, a new user is not stuck here: the app (the library, adding by hand) works. */}
        <Button
          variant="ghost"
          fullWidth
          wrap
          onClick={finishOnboarding}
          data-testid="onboarding-skip-offline"
        >
          {t('onboarding.deck.skipOffline')}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{t('onboarding.deck.title')}</legend>
          {decks.map(({ spec, words }, i) => {
            const key = suggestedKey(spec);
            const on = key === chosen;
            return (
              <label
                key={key}
                className={cn(
                  'flex min-h-18 cursor-pointer items-center gap-4 rounded-inner px-5 py-3.5 transition-colors duration-(--duration-micro) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  on ? 'bg-accent-soft' : 'hover:bg-hover',
                )}
              >
                <input
                  type="radio"
                  name="onboarding-deck"
                  value={key}
                  checked={on}
                  disabled={adding !== null}
                  onChange={() => setChosen(key)}
                  className="size-5 shrink-0 accent-(--color-accent)"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-lead font-semibold text-fg">{specTitle(t, spec)}</span>
                  <span className="text-meta text-fg-muted">
                    {t(
                      `onboarding.deck.hint.${i === 0 ? 'top500' : i === 1 ? 'top100' : measured ? 'verbs' : 'verbsLevel'}`,
                      {
                        count: words.length,
                        value: formatNumber(words.length),
                        level: spec.kind === 'levelPos' ? spec.level : '',
                      },
                    )}
                    {key === recommended && ` · ${t('onboarding.deck.recommended')}`}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className="px-2 text-ui text-fg-muted">{t('onboarding.deck.pace')}</p>
        {adding ? (
          <AddingProgress adding={adding} />
        ) : (
          <Button size="lg" fullWidth wrap onClick={() => void start()}>
            {t('onboarding.deck.start')}
          </Button>
        )}
      </>
    );
  }

  return (
    <>
      <StepCard
        testId="onboarding-deck"
        title={t('onboarding.deck.title')}
        body={t('onboarding.deck.body')}
      >
        {body}
      </StepCard>
      {!adding && <ManualLink />}
    </>
  );
}

/** "Ekleniyor… 400 / 500" with a bar, in place of the start button while the deck goes in. */
function AddingProgress({ adding }: { adding: { done: number; total: number } }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 px-2" role="status" data-testid="onboarding-deck-adding">
      <p className="tabular text-ui font-semibold text-fg">
        {adding.total > 0
          ? t('onboarding.deck.adding', {
              done: formatNumber(adding.done),
              total: formatNumber(adding.total),
            })
          : t('onboarding.deck.addingStart')}
      </p>
      <ProgressBar
        value={adding.done}
        max={Math.max(1, adding.total)}
        label={t('onboarding.deck.addingLabel')}
      />
      <p className="text-meta text-fg-muted">{t('onboarding.deck.addingHint')}</p>
    </div>
  );
}
