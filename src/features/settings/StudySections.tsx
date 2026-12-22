import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import type { NewCardOrder, Settings, ThemePref } from '@/domain/types';
import { Button, SegmentedControl, Select, Skeleton, Slider, Switch } from '@/ui';
import { FsrsOptimizerRow, RetentionHelper } from '@/features/fsrs/FsrsSettings';
import { SettingsRow, SettingsSection } from './SettingsLayout';
import {
  leechAutoSuspend,
  modeNewLimit,
  SESSION_CARD_CHOICES,
  sessionCards,
  studyOptionsOf,
} from '@/domain/studyOptions';
import { setTheme } from './themeSync';
import { getTextSize, setTextSize, TEXT_SIZES, type TextSize } from '@/ui/theme';
import { useAppSettings } from './useAppSettings';
import type { SettingsPatch } from '@/data';
import { useAuth } from '@/features/auth/session';
import {
  playPronunciation,
  pronunciationSupported,
  usePronunciationBusy,
} from '@/features/review/pronunciation';
import { TTS_SAMPLE_TEXT } from '../../../supabase/functions/_shared/tts-contract';

/** Local value while dragging; saved 400 ms after the last change (one write, one outbox row). */
function useDebouncedSetting<K extends keyof SettingsPatch & keyof Settings>(
  settings: Settings | undefined,
  key: K,
  update: (p: SettingsPatch) => Promise<void>,
): [Settings[K] | undefined, (v: Settings[K]) => void] {
  const [local, setLocal] = useState<Settings[K] | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const set = (v: Settings[K]) => {
    setLocal(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void update({ [key]: v } as SettingsPatch).then(() => setLocal(undefined));
    }, 400);
  };
  return [local ?? settings?.[key], set];
}

const pad = (n: number) => String(n).padStart(2, '0');

export function StudySection() {
  const { t } = useTranslation();
  const { settings, update } = useAppSettings();
  const [limit, setLimit] = useDebouncedSetting(settings, 'daily_new_limit', update);
  const [retention, setRetention] = useDebouncedSetting(settings, 'request_retention', update);
  const pct = Math.round((retention ?? 0.9) * 100);
  const retentionNote =
    pct < 85
      ? t('settings.study.retentionLow')
      : pct > 92
        ? t('settings.study.retentionHigh')
        : t('settings.study.retentionMid');

  if (!settings) {
    return (
      <SettingsSection id="calisma" title={t('settings.study.groupDaily')}>
        <div className="p-5">
          <Skeleton lines={4} />
        </div>
      </SettingsSection>
    );
  }

  return (
    <>
      <SettingsSection id="calisma" title={t('settings.study.groupDaily')}>
        <SettingsRow stack>
          <Slider
            label={t('settings.study.dailyNew')}
            value={limit ?? 10}
            min={0}
            max={Math.max(50, limit ?? 0)}
            step={1}
            onValueChange={setLimit}
            format={(v) =>
              v === 0 ? t('settings.study.noNew') : t('settings.study.cardsPerDay', { count: v })
            }
          />
          <p className="-mt-1 text-meta text-fg-muted">{t('settings.study.dailyNewHint')}</p>
        </SettingsRow>
        <SessionLengthRow settings={settings} update={update} />
      </SettingsSection>
      <SettingsSection id="hatirlama" title={t('settings.study.groupRecall')}>
        <SettingsRow stack>
          <Slider
            label={t('settings.study.retention')}
            value={pct}
            min={80}
            max={95}
            step={1}
            onValueChange={(v) => setRetention(v / 100)}
            format={(v) => `%${v}`}
          />
          <div className="-mt-1 flex flex-col gap-1 text-meta text-fg-muted" aria-live="polite">
            <p>{t('settings.study.retentionExplain', { pct })}</p>
            <p>{retentionNote}</p>
          </div>
        </SettingsRow>
      </SettingsSection>
    </>
  );
}

/** Anchors inside "Ayrıntılı ayarlar": a link to one of them opens the block. */
const ADVANCED_ANCHORS = ['ayrintili', 'hafiza', 'gun'];

/**
 * "Ayrıntılı ayarlar" of Çalışma, behind one step (ADR 0092): the order and the limits of new
 * cards, fitting the schedule to the user's memory, hard cards, the start of the day.
 */
export function StudyAdvancedSection() {
  const { t } = useTranslation();
  const { settings, update } = useAppSettings();
  const { hash } = useLocation();
  const linked = ADVANCED_ANCHORS.includes(hash.slice(1));
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? linked;
  if (!settings) return null;
  return (
    <div id="ayrintili" className="flex scroll-mt-20 flex-col gap-10">
      <Button
        variant="secondary"
        trailingIcon={open ? 'chevron-up' : 'chevron-down'}
        aria-expanded={open}
        className="self-start"
        onClick={() => setToggled(!open)}
      >
        {t('settings.study.advanced')}
      </Button>
      {open && (
        <>
          <SettingsSection id="yeni-kartlar" title={t('settings.study.groupNew')}>
            <NewOrderRow
              value={settings.new_card_order ?? 'smart'}
              onChange={(v) => update({ new_card_order: v })}
            />
            <ModeLimitRows settings={settings} update={update} />
            <SettingsRow>
              <Switch
                className="w-full"
                label={t('settings.study.showEasy')}
                description={t('settings.study.showEasyHint')}
                checked={settings.show_easy_candidates === true}
                onCheckedChange={(v) => void update({ show_easy_candidates: v })}
              />
            </SettingsRow>
          </SettingsSection>
          <SettingsSection id="hafiza" title={t('settings.study.groupMemory')}>
            <FsrsOptimizerRow />
            <RetentionHelper settings={settings} />
            <SettingsRow>
              <Switch
                className="w-full"
                label={t('settings.study.leechSuspend')}
                description={t('settings.study.leechSuspendHint')}
                checked={leechAutoSuspend(settings)}
                onCheckedChange={(v) =>
                  void update({
                    study_options: { ...studyOptionsOf(settings), leech_auto_suspend: v },
                  })
                }
              />
            </SettingsRow>
          </SettingsSection>
          <SettingsSection id="gun" title={t('settings.study.groupDay')}>
            <SettingsRow
              label={t('settings.study.dayStart')}
              description={t('settings.study.dayStartHint')}
            >
              <Select
                label={t('settings.study.dayStart')}
                hideLabel
                className="sm:w-36"
                value={String(settings.day_start_hour)}
                onValueChange={(v) => void update({ day_start_hour: Number(v) })}
                options={Array.from({ length: 24 }, (_, h) => ({
                  value: String(h),
                  label: `${pad(h)}:00`,
                }))}
              />
            </SettingsRow>
          </SettingsSection>
        </>
      )}
    </div>
  );
}

const MODE_LIMIT_CHOICES = [0, 3, 5, 10, 15, 20] as const;
type LimitedMode = 'production' | 'cloze' | 'dictation';

/**
 * v0.5.2 (ADR 0062): each of Üretim, Boşluk doldurma and Dikte may have its own daily limit of
 * first-time cards inside the shared "Günlük yeni kart" budget ("Ortak" = no own limit).
 */
function ModeLimitRows({
  settings,
  update,
}: {
  settings: Settings;
  update: (p: SettingsPatch) => Promise<void>;
}) {
  const { t } = useTranslation();
  const options = [
    { value: 'shared', label: t('settings.study.modeLimitShared') },
    ...MODE_LIMIT_CHOICES.map((n) => ({
      value: String(n),
      label: n === 0 ? t('settings.study.noNew') : t('settings.study.cardsPerDay', { count: n }),
    })),
  ];
  const set = (mode: LimitedMode, v: string) => {
    const opts = studyOptionsOf(settings);
    const limits = { ...opts.mode_new_limits, [mode]: v === 'shared' ? null : Number(v) };
    void update({ study_options: { ...opts, mode_new_limits: limits } });
  };
  return (
    <SettingsRow stack>
      <p className="text-meta text-fg-muted">{t('settings.study.modeLimitsHint')}</p>
      {(['production', 'cloze', 'dictation'] as const).map((m) => {
        const v = modeNewLimit(settings, m);
        return (
          <Select
            key={m}
            label={t('settings.study.modeLimit', { mode: t(`today.mode.${m}`) })}
            className="sm:w-56"
            value={v === null ? 'shared' : String(v)}
            onValueChange={(x) => set(m, x)}
            options={
              v === null || (MODE_LIMIT_CHOICES as readonly number[]).includes(v)
                ? options
                : [
                    ...options,
                    { value: String(v), label: t('settings.study.cardsPerDay', { count: v }) },
                  ]
            }
          />
        );
      })}
    </SettingsRow>
  );
}

/** "Oturum uzunluğu" (v0.5.2): a session of 10/20/30 cards, or the whole mode. */
function SessionLengthRow({
  settings,
  update,
}: {
  settings: Settings;
  update: (p: SettingsPatch) => Promise<void>;
}) {
  const { t } = useTranslation();
  const v = sessionCards(settings);
  return (
    <SettingsRow
      label={t('settings.study.sessionLength')}
      description={t('settings.study.sessionLengthHint')}
    >
      <Select
        label={t('settings.study.sessionLength')}
        hideLabel
        className="sm:w-40"
        value={v === null ? 'all' : String(v)}
        onValueChange={(x) =>
          void update({
            study_options: {
              ...studyOptionsOf(settings),
              session_cards: x === 'all' ? null : Number(x),
            },
          })
        }
        options={[
          { value: 'all', label: t('settings.study.sessionAll') },
          ...SESSION_CARD_CHOICES.map((n) => ({
            value: String(n),
            label: t('settings.study.cardsPerDay', { count: n }),
          })),
          ...(v !== null && !(SESSION_CARD_CHOICES as readonly number[]).includes(v)
            ? [{ value: String(v), label: t('settings.study.cardsPerDay', { count: v }) }]
            : []),
        ]}
      />
    </SettingsRow>
  );
}

/** "Yeni kelime sırası" (docs/decisions/0039): smart by default, or the order added. */
function NewOrderRow({
  value,
  onChange,
}: {
  value: NewCardOrder;
  onChange: (v: NewCardOrder) => Promise<void>;
}) {
  const { t } = useTranslation();
  // The choice shows at once; the stored value takes over once it changes (or on a failed save).
  const [pending, setPending] = useState<{ from: NewCardOrder; to: NewCardOrder } | null>(null);
  const shown = pending && pending.from === value ? pending.to : value;
  return (
    <SettingsRow stack>
      <SegmentedControl<NewCardOrder>
        legend={t('settings.study.newOrder')}
        value={shown}
        onValueChange={(v) => {
          setPending({ from: value, to: v });
          void onChange(v).catch(() => setPending(null));
        }}
        options={[
          { value: 'smart', label: t('settings.study.newOrderSmart') },
          { value: 'added', label: t('settings.study.newOrderAdded') },
        ]}
      />
      <p className="-mt-1 text-meta text-fg-muted" aria-live="polite">
        {shown === 'smart'
          ? t('settings.study.newOrderSmartHint')
          : t('settings.study.newOrderAddedHint')}
      </p>
    </SettingsRow>
  );
}

export function AppearanceSection() {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const [pref, setPref] = useState<ThemePref | null>(null);
  const value = pref ?? settings?.theme ?? 'system';
  return (
    <SettingsSection id="gorunum" title={t('settings.sections.gorunum')}>
      <SettingsRow stack>
        <SegmentedControl<ThemePref>
          legend={t('theme.label')}
          value={value}
          onValueChange={(v) => {
            setPref(v);
            void setTheme(v).then(() => setPref(null));
          }}
          options={[
            { value: 'system', label: t('theme.system') },
            { value: 'light', label: t('theme.light') },
            { value: 'dark', label: t('theme.dark') },
          ]}
        />
        <p className="-mt-1 text-meta text-fg-muted">{t('settings.appearance.hint')}</p>
      </SettingsRow>
      <TextSizeRow />
    </SettingsSection>
  );
}

/** App-wide text size, this device only (ADR 0090). The reader keeps its own size on top. */
function TextSizeRow() {
  const { t } = useTranslation();
  const [size, setSize] = useState<TextSize>(getTextSize);
  return (
    <SettingsRow stack>
      <SegmentedControl<TextSize>
        legend={t('settings.appearance.textSize')}
        value={size}
        onValueChange={(v) => {
          setSize(v);
          setTextSize(v);
        }}
        options={TEXT_SIZES.map((v) => ({
          value: v,
          label: t(`settings.appearance.textSizes.${v}`),
        }))}
      />
      <p className="-mt-1 text-meta text-fg-muted">{t('settings.appearance.textSizeHint')}</p>
    </SettingsRow>
  );
}

// The server allows exactly this text (it is on no card), so it must stay the shared constant.
const SAMPLE = TTS_SAMPLE_TEXT;

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => v.lang.replace('_', '-') === lang) ??
    null
  );
}

export function VoiceSection() {
  const { t } = useTranslation();
  const { settings, update } = useAppSettings();
  const supported = pronunciationSupported();
  const deviceSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  // Signed in, words come from the server's voice; the device voice is only the fallback.
  const serverVoice = useAuth().status === 'signed_in';
  const [speaking, setSpeaking] = useState(false);
  const [voiceMissing, setVoiceMissing] = useState(false);
  const { busy, run } = usePronunciationBusy();
  const voice = settings?.voice ?? 'en-US';

  useEffect(() => {
    if (!deviceSpeech) return;
    const check = () =>
      setVoiceMissing(window.speechSynthesis.getVoices().length > 0 && !pickVoice(voice));
    check();
    window.speechSynthesis.addEventListener?.('voiceschanged', check);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', check);
  }, [voice, deviceSpeech]);

  const test = () => {
    setSpeaking(true);
    run(() => {
      if (!playPronunciation(SAMPLE, voice, { onDone: () => setSpeaking(false) })) {
        setSpeaking(false);
      }
    });
  };

  return (
    <SettingsSection id="ses" title={t('settings.sections.ses')}>
      <SettingsRow stack>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <SegmentedControl<'en-US' | 'en-GB'>
            legend={t('settings.voice.accent')}
            className="flex-1"
            value={voice}
            onValueChange={(v) => void update({ voice: v })}
            options={[
              { value: 'en-US', label: t('settings.voice.us') },
              { value: 'en-GB', label: t('settings.voice.gb') },
            ]}
          />
          <Button
            variant="secondary"
            leadingIcon="speaker"
            onClick={test}
            loading={busy}
            disabled={!supported}
            aria-pressed={speaking}
            className="sm:mb-px"
          >
            {t('settings.voice.test')}
          </Button>
        </div>
        <p className="-mt-1 text-meta text-fg-muted">
          {!supported
            ? t('settings.voice.unsupported')
            : voiceMissing && !serverVoice
              ? t('settings.voice.missing')
              : t('settings.voice.hint')}
        </p>
      </SettingsRow>
    </SettingsSection>
  );
}
