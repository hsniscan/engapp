// "Cümle yapısı" (/study/cumle, decision 0095): ten sentences, one per screen, in the study
// session's frame. The learner finds the yüklem, özne, nesne… by tapping a word; then the Turkish
// opens with the same colours. Practice only: no FSRS, no review_logs, nothing is stored.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { logError, studySentences, type StudySentence } from '@/data';
import {
  askedRole,
  isSolved,
  openRoles,
  PARTS_ROUND_SIZE,
  type PartsQuiz,
  showAll,
  startQuiz,
  type TapResult,
  pickedPart,
  tapPart,
} from '@/domain/partsQuiz';
import { type ActionVia, isStrayTap } from '@/domain/tapGuard';
import { useAuth } from '@/features/auth/session';
import { StudyClose } from '@/features/review/CloseRow';
import { StudyFrame } from '@/features/review/StudyFrame';
import { scrollToShow } from '@/features/review/useRevealInView';
import { PART_KEY, SentencePair } from '@/features/sentence';
import { useOnline } from '@/lib/online';
import { Button, buttonClasses, EmptyState, ProgressBar, Skeleton } from '@/ui';
import { PartsSummary } from './PartsSummary';
import { PickSentence, type PickSentenceHandle } from './PickSentence';

/** Where the sentence stands: the study card's place (StudyCards). */
const SENTENCE_TOP = 'px-2 pt-[clamp(0.5rem,14vh_-_3rem,5rem)] pb-4';

/**
 * The solved English sentence stands letter for letter where the question's stood: SentencePair's
 * parts get wide sides for the finger, here they get PickSentence's (2 px, taken back by a margin)
 * and the same line wrapping. Wide sides in the question would show where the parts are.
 */
const SAME_PLACE =
  '[&_p]:text-wrap [&_[lang=en]_[data-part]]:-mx-0.5 [&_[lang=en]_[data-part]]:px-0.5!';

/** A new round for every visit, also "Bir tur daha". */
export function PartsRoute() {
  const location = useLocation();
  return <PartsScreen key={location.key} />;
}

export function PartsScreen() {
  const { t } = useTranslation();
  const [seed] = useState(() => Math.floor(Math.random() * 0x7fffffff));
  const [tries, setTries] = useState(0);
  const [sentences, setSentences] = useState<StudySentence[] | null>(null);
  useEffect(() => {
    let live = true;
    studySentences({ limit: PARTS_ROUND_SIZE, seed })
      .catch((e: unknown) => {
        void logError(e, 'parts.sentences');
        return [];
      })
      .then((list) => live && setSentences(list));
    return () => {
      live = false;
    };
  }, [seed, tries]);

  if (sentences === null)
    return (
      <StudyFrame top={<TopRow />}>
        <h1 className="sr-only">{t('partsStudy.title')}</h1>
        <p className="sr-only" role="status">
          {t('common.loading')}
        </p>
        <div className={SENTENCE_TOP}>
          <Skeleton lines={2} />
        </div>
      </StudyFrame>
    );
  if (sentences.length === 0)
    return (
      <NoSentences
        onRetry={() => {
          setSentences(null);
          setTries((n) => n + 1);
        }}
      />
    );
  return <Round sentences={sentences} />;
}

function TopRow({ at, total }: { at?: number; total?: number }) {
  const { t } = useTranslation();
  return (
    <div className="safe-top pb-2">
      <div className="flex min-h-14 items-center gap-3">
        <StudyClose />
        {at !== undefined && total !== undefined && (
          <>
            <ProgressBar
              value={at}
              max={total}
              size="md"
              className="ml-1.5"
              label={t('a11y.progress')}
              valueText={t('partsStudy.progress', { at, total })}
            />
            <span aria-hidden="true" className="tabular shrink-0 text-ui text-fg-muted">
              {at} / {total}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Nothing to work with yet: why, and the one thing that helps. */
function NoSentences({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const online = useOnline();
  const { status } = useAuth();
  const why = !online ? 'offline' : status === 'guest' ? 'guest' : 'none';
  return (
    <StudyFrame top={<TopRow />}>
      <h1 className="sr-only">{t('partsStudy.title')}</h1>
      <div data-testid="parts-empty" data-why={why}>
        <EmptyState
          pageTitle
          title={t('partsStudy.empty.title')}
          description={t(`partsStudy.empty.${why}`)}
          action={
            why === 'offline' ? (
              <Button size="lg" onClick={onRetry}>
                {t('common.retry')}
              </Button>
            ) : (
              <Link
                to={why === 'guest' ? '/auth' : '/oku'}
                className={buttonClasses({ size: 'lg' })}
              >
                {t(why === 'guest' ? 'partsStudy.empty.signIn' : 'partsStudy.empty.read')}
              </Link>
            )
          }
        />
      </div>
    </StudyFrame>
  );
}

interface RoundState {
  index: number;
  quiz: PartsQuiz;
  done: PartsQuiz[];
  result: TapResult | null;
  /** The part tapped by mistake last. */
  mistaken: number | null;
}

function Round({ sentences }: { sentences: readonly StudySentence[] }) {
  const { t } = useTranslation();
  const [s, setS] = useState<RoundState>(() => ({
    index: 0,
    quiz: startQuiz(sentences[0]!.parts),
    done: [],
    result: null,
    mistaken: null,
  }));
  const pick = useRef<PickSentenceHandle>(null);
  const next = useRef<HTMLButtonElement>(null);
  // Every change of the question or the buttons: the tap after it may be the end of a double tap.
  const changedAt = useRef(-Infinity);
  const focusAfter = useRef<'next' | 'word' | null>(null);
  const over = s.index >= sentences.length;
  const solved = isSolved(s.quiz);
  useLayoutEffect(() => {
    changedAt.current = performance.now();
  }, [s]);
  useEffect(() => {
    const to = focusAfter.current;
    focusAfter.current = null;
    if (to === 'next') next.current?.focus({ preventScroll: true });
    else if (to === 'word') pick.current?.focus({ preventScroll: true });
  }, [s]);
  // A long sentence or large text: the next one starts at the top, and the Turkish comes into view.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.closest('[data-study-scroll]')?.scrollTo?.({ top: 0 });
  }, [s.index]);
  useEffect(() => {
    const area = body.current?.closest('[data-study-scroll]');
    const tr = solved && body.current?.querySelector('[data-testid="sentence-tr"]');
    if (!area || !tr) return;
    const by = scrollToShow(tr.getBoundingClientRect(), area.getBoundingClientRect());
    if (by <= 0) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    area.scrollBy?.({ top: by, behavior: still ? 'auto' : 'smooth' });
  }, [solved]);
  const stray = (via: ActionVia) => isStrayTap(via, performance.now(), changedAt.current);

  if (over) return <PartsSummary done={s.done} />;

  const sentence = sentences[s.index]!;
  const onPick = (picked: readonly number[], via: ActionVia) => {
    if (stray(via)) return;
    const part = pickedPart(s.quiz, sentence.parts, picked);
    const { quiz, result } = tapPart(s.quiz, sentence.parts, part);
    if (isSolved(quiz) && via === 'key') focusAfter.current = 'next';
    setS({ ...s, quiz, result, mistaken: result?.kind === 'hint' ? part : null });
  };
  const onShowAll = (keyboard: boolean) => {
    if (stray('tap')) return;
    if (keyboard) focusAfter.current = 'next';
    setS({ ...s, quiz: showAll(s.quiz), result: null, mistaken: null });
  };
  const onNext = (keyboard: boolean) => {
    if (stray('tap')) return;
    const index = s.index + 1;
    if (keyboard) focusAfter.current = 'word';
    setS({
      index,
      quiz: index < sentences.length ? startQuiz(sentences[index]!.parts) : s.quiz,
      done: [...s.done, s.quiz],
      result: null,
      mistaken: null,
    });
  };
  const last = s.index === sentences.length - 1;

  return (
    <StudyFrame
      top={<TopRow at={s.index + 1} total={sentences.length} />}
      scrollLabel={t('partsStudy.sentence')}
      footer={
        <div className="flex flex-col gap-3">
          <Question quiz={s.quiz} result={s.result} />
          {solved ? (
            <Button
              ref={next}
              size="lg"
              fullWidth
              className="h-16"
              onKeyDown={(e) => {
                // A key held down on the last word must not run on into the next sentence.
                if (e.repeat) e.preventDefault();
              }}
              onClick={(e) => onNext(e.detail === 0)}
            >
              {t(last ? 'partsStudy.finish' : 'partsStudy.next')}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="lg"
              fullWidth
              className="h-16 text-fg-muted"
              onClick={(e) => onShowAll(e.detail === 0)}
            >
              {t('partsStudy.showAll')}
            </Button>
          )}
        </div>
      }
    >
      <h1 className="sr-only">{t('partsStudy.title')}</h1>
      <div key={s.index} ref={body} className={SENTENCE_TOP} data-solved={solved}>
        {solved ? (
          <SentencePair sentence={sentence} size="lg" className={SAME_PLACE} />
        ) : (
          <PickSentence
            ref={pick}
            text={sentence.en}
            parts={sentence.parts}
            open={openRoles(s.quiz)}
            mistaken={s.mistaken}
            onPick={onPick}
          />
        )}
      </div>
    </StudyFrame>
  );
}

/** What the last tap was, then the question that is open now; read out as one message. */
function Question({ quiz, result }: { quiz: PartsQuiz; result: TapResult | null }) {
  const { t } = useTranslation();
  const asked = askedRole(quiz);
  const said = !result
    ? null
    : result.kind === 'hint'
      ? t(`partsStudy.hint.${PART_KEY[result.tapped]}`)
      : result.kind === 'known' || result.kind === 'outside'
        ? t(`partsStudy.${result.kind}`)
        : t(`partsStudy.${result.kind}.${PART_KEY[result.role]}`, { count: result.count });
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      data-testid="parts-question"
      className="flex flex-col items-center gap-1 px-2 text-center empty:hidden"
    >
      {/* The line keeps its room, so the question does not move when something is said. */}
      <p className="min-h-6 text-ui text-fg-muted" data-testid="parts-said">
        {said}
      </p>
      {asked && (
        <p id="parts-question">
          <span className="block text-title font-semibold text-ink">
            {t(`partsStudy.ask.${PART_KEY[asked]}`)}
          </span>{' '}
          <span className="block text-body text-fg-muted">
            {t(`sentence.role.${PART_KEY[asked]}.ask`)}
          </span>
        </p>
      )}
    </div>
  );
}
