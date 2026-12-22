// The text to read, as one line of Bugün (ADR 0092): the one left unfinished, otherwise the
// library text that best fits the user's difficulty (or the closest harder one, called so), which opens itself in the reader; nothing
// when there is neither (Oku and the (+) sheet are where texts are added). The library's data
// code is loaded on demand (it stays out of the start-up bundle, decision 0053).
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { db, lastUnfinishedText, logError, readingDifficultyOf } from '@/data';
import type { GradedSummary } from '@/data/library';
import { readerPath } from '@/domain/texts';
import { gradedReaderPath } from '@/features/library/openReading';
import { useAppSettings } from '@/features/settings/useAppSettings';
import { PlaceRow, PlaceRowSkeleton } from '@/features/home/PlaceRow';

const SUGGEST_DELAY_MS = 1500;

function useSuggestion(enabled: boolean): GradedSummary | null | undefined {
  const { settings } = useAppSettings();
  const difficulty = settings ? readingDifficultyOf(settings) : null;
  const [state, setState] = useState<{ key: string; value: GradedSummary | null } | null>(null);
  useEffect(() => {
    if (!enabled || !difficulty) return;
    let live = true;
    // Scoring the library reads every card: wait until Bugün itself has painted.
    const timer = setTimeout(() => {
      import('@/data/library')
        .then((m) => m.suggestedGradedTexts(difficulty, 1))
        .then((list) => live && setState({ key: difficulty, value: list[0] ?? null }))
        .catch((e: unknown) => {
          void logError(e, 'reader.today.suggest');
          if (live) setState({ key: difficulty, value: null });
        });
    }, SUGGEST_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, difficulty]);
  if (!enabled) return null;
  return state && state.key === difficulty ? state.value : undefined;
}

export function TodayReading() {
  const { t } = useTranslation();
  const last = useLiveQuery(() => lastUnfinishedText(), []);
  // Without the library on this device there is nothing to wait for.
  const hasLibrary = useLiveQuery(async () => (await db.graded_catalog.count()) > 0, []);
  const suggestion = useSuggestion(last === null && hasLibrary === true);
  if (last) {
    const pct = last.body.length ? Math.round((last.progress_offset / last.body.length) * 100) : 0;
    return (
      <PlaceRow
        to={readerPath(last.id)}
        term
        title={last.title}
        body={pct > 0 ? t('reader.today.continue', { pct }) : t('reader.today.start')}
        testId="today-reading"
      />
    );
  }
  // The place of the row is kept while the library is scored, so nothing under it moves.
  if (suggestion === undefined) return <PlaceRowSkeleton />;
  if (!suggestion) return null;
  return (
    <PlaceRow
      to={gradedReaderPath(suggestion.id)}
      term
      title={suggestion.title}
      body={t(suggestion.fit === 1 ? 'reader.today.stretch' : 'reader.today.suggested', { level: suggestion.level, count: suggestion.words })}
      testId="today-reading-suggestion"
    />
  );
}
