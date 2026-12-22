// The foot of a card the learner answers in their head: one quiet question and one button.
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/ui';

export function ShowAnswer({
  ref,
  hint,
  onShow,
}: {
  ref?: Ref<HTMLButtonElement>;
  hint: string;
  onShow: (viaKeyboard: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-center text-ui text-fg-muted">{hint}</p>
      <Button ref={ref} size="lg" fullWidth className="h-16" onClick={(e) => onShow(e.detail === 0)}>
        {t('review.showAnswer')}
      </Button>
      {/* Only where there is a real keyboard next to a mouse. */}
      <p className="hidden text-meta text-fg-muted [@media(hover:hover)_and_(pointer:fine)]:block">
        {t('study.spaceKey')}
      </p>
    </div>
  );
}
