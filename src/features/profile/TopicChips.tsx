import { useTranslation } from 'react-i18next';
import { TOPIC_KEYS, type TopicKey } from '@/domain/topics';
import { cn } from '@/ui';

/** The topic list as toggle buttons. A turned-off topic is marked; picking it turns it on. */
export function TopicChips({
  selected,
  muted,
  onToggle,
  labelledBy,
  compact,
}: {
  selected: ReadonlySet<TopicKey>;
  muted?: ReadonlySet<TopicKey>;
  onToggle: (topic: TopicKey, on: boolean) => void;
  labelledBy?: string;
  /** Smaller chips (36 px with a 44 px hit area) for the home card. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <ul role="list" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {TOPIC_KEYS.map((topic) => {
        const on = selected.has(topic);
        const off = !on && muted?.has(topic);
        return (
          <li key={topic}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(topic, !on)}
              className={cn(
                'relative inline-flex items-center gap-1.5 rounded-full font-semibold',
                compact
                  ? "min-h-9 px-3 text-meta after:absolute after:-inset-1 after:content-['']"
                  : 'min-h-11 min-w-11 px-4 text-ui',
                'transition-colors duration-(--duration-micro) ease-standard',
                on
                  ? 'bg-accent text-accent-fg'
                  : 'bg-field hover:bg-field-hover',
                !on && (off ? 'text-fg-muted' : 'text-fg'),
              )}
            >
              {t(`topics.${topic}`)}
              {off && <span className="text-meta font-normal">· {t('profile.mutedShort')}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
