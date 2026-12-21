import type { ComponentPropsWithRef } from 'react';
import { cn } from './cn';
import { Kbd } from './Kbd';
import { ratingLook, type Rating } from './rating';

export interface RatingButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  /** Picks the look from the one rating map. */
  rating: Rating;
  label: string;
  /** Keyboard shortcut hint, shown on devices with a keyboard. */
  shortcut?: string;
}

/**
 * One answer button of a practice round ("Bilemedim" / "Bildim"), from the one rating map
 * (`ratingLook`): 64 px tall. The study session has its own bar (features/review/RatingBar).
 */
export function RatingButton({ rating, label, shortcut, className, ...rest }: RatingButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'group relative flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 rounded-control px-2 py-2',
        'transition-[background-color,filter,transform] duration-(--duration-micro) ease-standard motion-safe:active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-45',
        ratingLook[rating].button,
        className,
      )}
      {...rest}
    >
      <span className="text-ui font-semibold">{label}</span>
      {shortcut && (
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 hidden md:pointer-fine:flex">
          <Kbd size="sm">{shortcut}</Kbd>
        </span>
      )}
    </button>
  );
}
