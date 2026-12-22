// Goals on İlerleme (v0.3 İP7): one bar for each goal the user set, and the
// dialog that sets them with a suggestion each (domain/goals.ts: 80th percentile of the last
// 8 weeks, rounded). The user decides; nothing is set without them.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { getGoalsView, type GoalsView, logError, setGoals, updateGoals } from '@/data';
import { CEFR_ORDER } from '@/domain/deckFilter';
import {
  dayMinutesGoal,
  DAY_MINUTES_LIMITS,
  GOAL_KEYS,
  GOAL_LIMITS,
  type GoalKey,
  type GoalProgress,
  type Goals,
} from '@/domain/goals';
import type { CefrLevel } from '@/domain/types';
import { formatNumber } from '@/features/stats/format';
import { KeySection } from '@/features/stats/KeySection';
import { Button, Dialog, ProgressBar, Select, TextField, toast } from '@/ui';

/**
 * The one place goals are set (v0.5.1: Profil and Bugün link here; /progress?edit=goals opens
 * the dialog at once).
 */
export function GoalsSection() {
  const { t } = useTranslation();
  const view = useLiveQuery(() => getGoalsView(Date.now()), []);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(() => params.get('edit') === 'goals');
  const close = () => {
    setOpen(false);
    if (params.has('edit')) {
      const next = new URLSearchParams(params);
      next.delete('edit');
      setParams(next, { replace: true });
    }
  };
  if (!view) return null;
  const day = dayMinutesGoal(view.goals);
  const level = view.goals.target_level ?? null;
  const hasGoals = view.progress.length > 0 || day !== null || level !== null;
  return (
    <KeySection
      id="goals-title"
      testId="goals"
      title={t('goals.title')}
      note={hasGoals ? undefined : t('goals.intro')}
      action={
        hasGoals ? (
          <Button variant="ghost" size="sm" className="-mr-3.5" onClick={() => setOpen(true)}>
            {t('goals.change')}
          </Button>
        ) : undefined
      }
    >
      {hasGoals ? (
        <>
          {view.progress.length > 0 && (
            <ul className="flex flex-col gap-5">
              {view.progress.map((p) => (
                <GoalLine key={p.key} progress={p} />
              ))}
            </ul>
          )}
          {(day !== null || level !== null) && (
            <p className="text-ui text-fg-muted" data-testid="goals-day-level">
              {[
                day !== null ? t('goals.dayLine', { count: day }) : null,
                level !== null ? t('profile.home.goalLevel', { level }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </>
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
          {t('goals.set')}
        </Button>
      )}
      {open ? <GoalsDialog view={view} onClose={close} /> : null}
    </KeySection>
  );
}

function GoalLine({ progress: p }: { progress: GoalProgress }) {
  const { t } = useTranslation();
  const label = t(`goals.short.${p.key}`);
  const value = t(`goals.unit.${p.key}`, { count: p.value });
  const target = t(`goals.unit.${p.key}`, { count: p.target });
  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-ui text-fg">{label}</span>
        <span className="tabular text-ui font-semibold text-fg">
          {formatNumber(p.value)} / {target}
          {p.met ? <span className="ml-1.5 text-accent-text">· {t('goals.met')}</span> : null}
        </span>
      </div>
      <ProgressBar
        value={Math.min(1, p.ratio)}
        max={1}
        size="md"
        label={t('goals.ringLabel', { label, value: formatNumber(p.value), target })}
        valueText={`${value} / ${target}`}
      />
    </li>
  );
}

type NumberKey = GoalKey | 'day_minutes';
type Draft = Record<NumberKey, string>;

/** The number fields, in the dialog's order: the home's daily minutes, then the report's goals. */
const NUMBER_KEYS: readonly NumberKey[] = ['day_minutes', ...GOAL_KEYS];
const LIMITS: Record<NumberKey, { min: number; max: number; step: number }> = {
  ...GOAL_LIMITS,
  day_minutes: DAY_MINUTES_LIMITS,
};
/** Select value for "no target level set" (Radix Select items cannot have an empty value). */
const AUTO_LEVEL = 'auto';

function validate(key: NumberKey, raw: string): number | null | 'invalid' {
  const s = raw.trim();
  if (s === '') return null;
  const n = Number(s);
  const { min, max, step } = LIMITS[key];
  if (!Number.isInteger(n) || n < min || n > max || n % step !== 0) return 'invalid';
  return n;
}

/** Levels the user can aim for: those above the current one, and the stored one if any. */
function targetOptions(level: CefrLevel, stored: CefrLevel | null | undefined): CefrLevel[] {
  const above = CEFR_ORDER.slice(CEFR_ORDER.indexOf(level) + 1);
  return CEFR_ORDER.filter((l) => above.includes(l) || l === stored);
}

export function GoalsDialog({ view, onClose }: { view: GoalsView; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Draft>(() => {
    const d = {} as Draft;
    for (const k of NUMBER_KEYS) d[k] = view.goals[k] ? String(view.goals[k]) : '';
    return d;
  });
  const [target, setTarget] = useState<string>(view.goals.target_level ?? AUTO_LEVEL);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const parsed = NUMBER_KEYS.map((k) => [k, validate(k, draft[k])] as const);
  const invalid = parsed.some(([, v]) => v === 'invalid');
  const levels = targetOptions(view.level, view.goals.target_level);

  // Every goal this dialog knows is written (null clears one), so a goal it does not show
  // survives; "clear all" (null) removes them all.
  const save = (goals: Goals | null) => {
    setSaving(true);
    (goals ? updateGoals(goals) : setGoals(null))
      .then(() => {
        toast({ title: goals ? t('goals.saved') : t('goals.cleared'), tone: 'success' });
        onClose();
      })
      .catch((e: unknown) => void logError(e, 'goals.save'))
      .finally(() => setSaving(false));
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('goals.dialogTitle')}
      description={t('goals.dialogDescription')}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => save(null)}>
            {t('goals.clearAll')}
          </Button>
          <Button
            disabled={saving}
            onClick={() => {
              setTried(true);
              if (invalid) return;
              const goals: Goals = {
                target_level: target === AUTO_LEVEL ? null : (target as CefrLevel),
              };
              for (const [k, v] of parsed) goals[k] = typeof v === 'number' ? v : null;
              save(goals);
            }}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Select
          label={t('goals.target_level')}
          value={target}
          onValueChange={setTarget}
          hint={t('goals.targetLevelHint', { level: view.level })}
          options={[
            { value: AUTO_LEVEL, label: t('goals.targetLevelAuto') },
            ...levels.map((l) => ({ value: l, label: `${l} · ${t(`settings.levels.${l}`)}` })),
          ]}
        />
        {NUMBER_KEYS.map((k) => {
          const { min, max, step } = LIMITS[k];
          const bad = tried && validate(k, draft[k]) === 'invalid';
          const error = bad
            ? step > 1
              ? t('goals.rangeStep', { min, max, step })
              : t('goals.range', { min, max })
            : undefined;
          if (k === 'day_minutes')
            return (
              <TextField
                key={k}
                label={t('goals.day_minutes')}
                inputMode="numeric"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                error={error}
                hint={t('goals.dayMinutesHint')}
              />
            );
          const sug = view.suggestions[k];
          return (
            <div key={k} className="flex flex-col gap-1.5">
              <TextField
                label={t(`goals.${k}`)}
                inputMode="numeric"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                error={error}
                hint={`${t('goals.suggestion', { value: t(`goals.unit.${k}`, { count: sug.value }) })} ${
                  sug.basis === 'history'
                    ? t('goals.suggestionHistory', { count: sug.weeks })
                    : t('goals.suggestionDefault')
                }`}
              />
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() => setDraft({ ...draft, [k]: String(sug.value) })}
                aria-label={`${t('goals.useSuggestion')}: ${t(`goals.${k}`)}`}
              >
                {t('goals.useSuggestion')}
              </Button>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
