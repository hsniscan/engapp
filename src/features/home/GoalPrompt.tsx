// No daily goal yet: one quiet note with three presets (10 / 15 / 20 dk) instead of empty rings
// (docs/design.md §4.1, item 7). Goals otherwise live in İlerleme and Ayarlar → Çalışma.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { logError, updateGoals } from '@/data';
import { Chip, ChipRow, toast } from '@/ui';
import { HomeNote } from './HomeNote';

/** Daily minutes offered in one tap when no goal is set. */
const DAY_GOAL_PRESETS = [10, 15, 20] as const;

export function GoalPrompt() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<number | null>(null);
  const set = async (minutes: number) => {
    setBusy(minutes);
    try {
      await updateGoals({ day_minutes: minutes });
    } catch (e) {
      void logError(e, 'home.dayGoal');
      toast({ title: t('today.goalSetFailed'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <HomeNote
      titleId="goal-prompt-title"
      title={t('today.goalSetDay')}
      data-testid="home-goals"
    >
      <p>{t('today.goalSetBody')}</p>
      <div data-testid="goal-presets" className="mt-2">
        <ChipRow label={t('today.goalSetDay')} bleed={false}>
          {DAY_GOAL_PRESETS.map((n) => (
            <Chip key={n} disabled={busy !== null} onClick={() => void set(n)}>
              {t('today.goalPreset', { count: n })}
            </Chip>
          ))}
        </ChipRow>
      </div>
    </HomeNote>
  );
}
