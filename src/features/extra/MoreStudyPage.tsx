// "Biraz daha çalış": ways to keep going once today's words are done. Extra new words (today
// only), a practice round that never changes the schedule, then plain rows: listening, Dikte,
// Cümle yapısı (ADR 0095) and tomorrow's words now (ordinary reviews). Only what can be done is on the page (ADR 0092).
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { addExtraNew, getMoreStudyOverview, logError, type MoreStudyOverview } from '@/data';
import { PRACTICE_SIZES, type PracticeSize, type PracticeSource } from '@/domain/practice';
import { handsFreeHref } from '@/domain/handsFree';
import { PartsRow } from '@/features/parts/PartsRow';
import { ModeRow } from '@/features/review/ModeRow';
import { modeText, startLabel } from '@/features/review/modeText';
import { modeLeft, type TodayStudy, useTodayStudy } from '@/features/review/studyModes';
import {
  Button,
  buttonClasses,
  ListGroup,
  ListRow,
  PageFrame,
  Select,
  Skeleton,
  toast,
} from '@/ui';
import { extraNewSteps, practiceHref, quickPracticeSource } from './links';
import { MoreSection } from './MoreSection';
import { PillRadios } from './PillRadios';

export function MoreStudyPage() {
  const { t } = useTranslation();
  const data = useLiveQuery(() => getMoreStudyOverview(), []);
  // The day's numbers are Bugün's (every mode, the same estimate; ADR 0055).
  const today = useTodayStudy();
  // "Kaç kelime?" is for the practice round and for listening.
  const [size, setSize] = useState<PracticeSize>(PRACTICE_SIZES[0]);
  const description =
    !data || !today
      ? ' '
      : today.left > 0
        ? t('more.descPending', { count: today.left, min: today.minutes })
        : t('more.descDone');

  return (
    <PageFrame
      width="reading"
      back={{ to: '/', label: t('nav.home') }}
      title={t('more.title')}
      description={description}
    >
      {!data || !today ? (
        <div aria-busy="true" className="flex flex-col gap-9 px-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} lines={3} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-9">
          {today.nextReady && (
            <Link
              to={`/study?mode=${today.nextReady}`}
              data-testid="more-start"
              className={buttonClasses({ size: 'lg', fullWidth: true, wrap: true })}
            >
              {startLabel(t, today.nextReady)}
            </Link>
          )}
          <NewCardsSection data={data} />
          <PracticeSection data={data} size={size} onSize={setSize} />
          <OtherWays data={data} today={today} size={size} />
        </div>
      )}
    </PageFrame>
  );
}

function NewCardsSection({ data }: { data: MoreStudyOverview }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<number | null>(null);
  // The mode with first-time cards waiting (v0.5.2, review B6); none while new cards are paused.
  const mode = data.newPaused ? null : data.extraMode;
  const steps = mode ? extraNewSteps(data.newWaitingByMode[mode]) : [];

  const add = async (n: number) => {
    setBusy(n);
    try {
      if (!mode) return;
      await addExtraNew(n, mode);
      await navigate(`/study?mode=${mode}`);
    } catch (e) {
      void logError(e, 'more:addExtraNew');
      toast({ title: t('more.addFailed'), tone: 'danger' });
      setBusy(null);
    }
  };

  return (
    <MoreSection
      id="more-new"
      title={t('more.newTitle')}
      body={
        <p className="tabular">
          {data.newPaused
            ? t('more.newPaused')
            : !mode
              ? t('more.newNone')
              : mode === 'word'
                ? t('more.newWaiting', { count: data.newWaitingByMode[mode] })
                : t('more.newWaitingMode', {
                    count: data.newWaitingByMode[mode],
                    mode: modeText(t, mode, 'name'),
                  })}
          {data.extraNewToday > 0 && ` ${t('more.newExtraToday', { count: data.extraNewToday })}`}
        </p>
      }
    >
      {steps.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {steps.map((n) => (
            <Button
              key={n}
              variant="tonal"
              loading={busy === n}
              disabled={busy !== null}
              onClick={() => void add(n)}
            >
              {t('more.newAdd', { count: n })}
            </Button>
          ))}
        </div>
      ) : (
        <Link to="/add" className={buttonClasses({ variant: 'tonal' })}>
          {t('more.addCards')}
        </Link>
      )}
    </MoreSection>
  );
}

interface SourceOption {
  value: PracticeSource;
  label: string;
  hint: string;
  count: number;
}

function PracticeSection({
  data,
  size,
  onSize,
}: {
  data: MoreStudyOverview;
  size: PracticeSize;
  onSize: (size: PracticeSize) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { practice } = data;
  const options: SourceOption[] = [
    {
      value: 'hard',
      label: t('more.sourceHard'),
      hint: t('more.sourceHardHint'),
      count: practice.hard,
    },
    {
      value: 'recent',
      label: t('more.sourceRecent'),
      hint: t('more.sourceRecentHint'),
      count: practice.recent,
    },
  ];
  if (practice.tags.length > 0) {
    options.push({
      value: 'tag',
      label: t('more.sourceTag'),
      hint: t('more.sourceTagHint'),
      count: practice.tags.reduce((a, x) => Math.max(a, x.count), 0),
    });
  }
  if (practice.decks.length > 0) {
    options.push({
      value: 'deck',
      label: t('more.sourceDeck'),
      hint: t('more.sourceDeckHint'),
      count: practice.decks.reduce((a, x) => Math.max(a, x.count), 0),
    });
  }
  if (practice.interests > 0) {
    options.push({
      value: 'interests',
      label: t('more.sourceInterests'),
      hint: t('more.sourceInterestsHint'),
      count: practice.interests,
    });
  }
  const firstAvailable = options.find((o) => o.count > 0)?.value ?? 'hard';
  const [picked, setPicked] = useState<PracticeSource | null>(null);
  const source =
    picked && options.some((o) => o.value === picked && o.count > 0) ? picked : firstAvailable;
  const [tagPicked, setTag] = useState<string | null>(null);
  const tag =
    tagPicked && practice.tags.some((x) => x.tag === tagPicked)
      ? tagPicked
      : (practice.tags[0]?.tag ?? null);
  const [deckPicked, setDeck] = useState<string | null>(null);
  const deck =
    deckPicked && practice.decks.some((x) => x.id === deckPicked)
      ? deckPicked
      : (practice.decks[0]?.id ?? null);
  const chosen = options.find((o) => o.value === source) ?? options[0]!;
  if (options.every((o) => o.count === 0)) return null;

  return (
    <MoreSection
      id="more-practice"
      title={t('more.practiceTitle')}
      body={<p>{t('more.practiceBody')}</p>}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void navigate(
            practiceHref({
              source,
              size,
              tag: source === 'tag' ? tag : null,
              deck: source === 'deck' ? deck : null,
            }),
          );
        }}
      >
        <div>
          <PillRadios
            legend={t('more.sourceLegend')}
            options={options.map((o) => ({
              value: o.value,
              label: o.label,
              disabled: o.count === 0,
            }))}
            value={source}
            onValueChange={setPicked}
          />
          <p aria-live="polite" className="tabular mt-2.5 px-2 text-meta text-fg-muted">
            {source !== 'tag' &&
              source !== 'deck' &&
              `${t('more.sourceCount', { count: chosen.count })} · `}
            {chosen.hint}
          </p>
        </div>

        {source === 'tag' && tag && (
          <Select
            label={t('more.tagLabel')}
            value={tag}
            onValueChange={setTag}
            options={practice.tags.map((x) => ({
              value: x.tag,
              label: `${x.tag} · ${t('more.sourceCount', { count: x.count })}`,
            }))}
          />
        )}

        {source === 'deck' && deck && (
          <Select
            label={t('more.deckLabel')}
            value={deck}
            onValueChange={setDeck}
            options={practice.decks.map((x) => ({
              value: x.id,
              label: `${x.name} · ${t('more.sourceCount', { count: x.count })}`,
            }))}
          />
        )}

        <PillRadios
          legend={t('more.sizeLegend')}
          options={PRACTICE_SIZES.map((n) => ({
            value: String(n),
            label: t('more.size', { count: n }),
          }))}
          value={String(size)}
          onValueChange={(v) => onSize(Number(v) as PracticeSize)}
        />

        <Button type="submit" variant="tonal" size="lg" fullWidth wrap>
          {t('more.practiceStart')}
        </Button>
      </form>
    </MoreSection>
  );
}

/** What needs no choice: one row each, only when there is something in it; Cümle yapısı always. */
function OtherWays({
  data,
  today,
  size,
}: {
  data: MoreStudyOverview;
  today: TodayStudy;
  size: PracticeSize;
}) {
  const { t } = useTranslation();
  const dictation = today.dictation ? modeLeft(today.counts.dictation) : 0;
  // The words heard: the hard ones first, else the recent ones.
  const heard = quickPracticeSource(data);
  return (
    <ListGroup plain aria-label={t('today.otherStudy')}>
      {heard && (
        <ListRow
          to={handsFreeHref(heard, size)}
          gutter="page"
          testId="more-hands-free"
          title={t('modes.handsFree.moreTitle')}
          description={t('modes.handsFree.moreBody')}
        />
      )}
      {dictation > 0 && (
        <ModeRow mode="dictation" count={today.counts.dictation} testId="more-dictation" />
      )}
      <PartsRow />
      {data.aheadCount > 0 && (
        <ListRow
          to="/study?mode=ahead"
          gutter="page"
          testId="more-ahead"
          title={t('today.moreAheadTitle')}
          description={t('today.moreAheadBody')}
        />
      )}
    </ListGroup>
  );
}
