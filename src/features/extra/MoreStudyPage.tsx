// "Biraz daha çalış": once today's reviews are done, three ways to keep going.
//   1. extra new cards (today only), 2. a practice round that never changes the schedule,
//   3. tomorrow's reviews now (ordinary reviews).
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { addExtraNew, getMoreStudyOverview, logError, type MoreStudyOverview } from '@/data';
import { PRACTICE_SIZES, type PracticeSize, type PracticeSource } from '@/domain/practice';
import { Button, buttonClasses, PageFrame, Select, Skeleton, toast } from '@/ui';
import { ListenSection } from '@/features/practice/ListenSection';
import { startLabel } from '@/features/review/modeText';
import { useTodayStudy } from '@/features/review/studyModes';
import { extraNewSteps, practiceHref } from './links';
import { MoreSection } from './MoreSection';
import { PillRadios } from './PillRadios';

export function MoreStudyPage() {
  const { t } = useTranslation();
  const data = useLiveQuery(() => getMoreStudyOverview(), []);
  // The day's numbers are Bugün's (every mode, the same estimate; ADR 0055).
  const today = useTodayStudy();
  const description = !data || !today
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
        <div aria-busy="true" className="flex flex-col gap-12 px-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} lines={3} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-12">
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
          <PracticeSection data={data} />
          <ListenSection data={data} />
          <AheadSection data={data} />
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
        <>
          <p>{t('more.newBody')}</p>
          <p className="tabular mt-1 text-fg">
            {data.newPaused
              ? t('more.newPaused')
              : mode
                ? t('more.newWaitingMode', {
                    count: data.newWaitingByMode[mode],
                    mode: t(`today.mode.${mode}`),
                  })
                : t('more.newNone')}
            {data.extraNewToday > 0 && (
              <span className="text-fg-muted">
                {' · '}
                {t('more.newExtraToday', { count: data.extraNewToday })}
              </span>
            )}
          </p>
        </>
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

function PracticeSection({ data }: { data: MoreStudyOverview }) {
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
  const [size, setSize] = useState<PracticeSize>(10);
  const chosen = options.find((o) => o.value === source) ?? options[0]!;
  const nothing = options.every((o) => o.count === 0);

  return (
    <MoreSection
      id="more-practice"
      title={t('more.practiceTitle')}
      body={<p>{t('more.practiceBody')}</p>}
    >
      {nothing ? (
        <p className="px-2 text-ui text-fg">{t('more.practiceNone')}</p>
      ) : (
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
            onValueChange={(v) => setSize(Number(v) as PracticeSize)}
          />

          <Button type="submit" variant="tonal" size="lg" fullWidth wrap>
            {t('more.practiceStart')}
          </Button>
        </form>
      )}
    </MoreSection>
  );
}

function AheadSection({ data }: { data: MoreStudyOverview }) {
  const { t } = useTranslation();
  const n = data.aheadCount;
  return (
    <MoreSection
      id="more-ahead"
      title={t('more.aheadTitle')}
      body={
        n > 0 ? (
          <>
            <p>{t('more.aheadBody', { count: n })}</p>
            <p className="mt-1 text-meta">{t('more.aheadNote')}</p>
          </>
        ) : (
          <p>{t('more.aheadNone')}</p>
        )
      }
    >
      {n > 0 && (
        <Link
          to="/study?mode=ahead"
          className={buttonClasses({ variant: 'tonal', size: 'lg', fullWidth: true, wrap: true })}
        >
          {t('more.aheadStart')}
        </Link>
      )}
    </MoreSection>
  );
}
