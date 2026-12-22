// The answer of the study session (ADR 0092): "Bilemedim" / "Bildim" when the learner judges
// alone, one "Devam" (and a quiet correction) after a checked answer.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Rating, type RatingValue } from '@/domain/types';
import { renderRoute } from '@/test/ui';
import { RatingBar, type RatingBarProps } from './RatingBar';

function show(props: Partial<RatingBarProps> = {}) {
  const onAnswer = vi.fn<(rating: RatingValue, viaKeyboard: boolean) => void>();
  const utils = renderRoute(<RatingBar knew={Rating.Good} onAnswer={onAnswer} {...props} />);
  return { onAnswer, ...utils };
}
const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
  act(() => void fireEvent.keyDown(target, { key, ...init }));
/** A real tap or click has a click count; Space / Enter on a button gives detail 0. */
const tap = (el: HTMLElement) => fireEvent.click(el, { detail: 1 });

describe('RatingBar: the learner judges alone', () => {
  it('asks one question with two answers, no intervals and no rating names', () => {
    show();
    const group = screen.getByRole('group', { name: 'Hatırladın mı?' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Bilemedim', 'Bildim']);
    expect(document.body.textContent).not.toMatch(/Tekrar|Zor|İyi|Kolay|yarın|dk|gün/);
    expect(screen.queryByTestId('rating-continue')).toBeNull();
    expect(screen.queryByTestId('rating-correct')).toBeNull();
  });

  it('"Bilemedim" is Tekrar, on one tap', () => {
    const { onAnswer } = show({ knew: Rating.Easy });
    tap(screen.getByRole('button', { name: 'Bilemedim' }));
    expect(onAnswer.mock.calls).toEqual([[Rating.Again, false]]);
  });

  it.each([
    [Rating.Hard, 'hard'],
    [Rating.Good, 'good'],
    [Rating.Easy, 'easy'],
  ] as const)('"Bildim" stores the rating of the pace (%i)', (knew, name) => {
    const { onAnswer } = show({ knew });
    const button = screen.getByRole('button', { name: 'Bildim' });
    expect(button).toHaveAttribute('data-rating', name);
    tap(button);
    expect(onAnswer.mock.calls).toEqual([[knew, false]]);
  });

  it('says when a button was pressed with the keyboard', () => {
    const { onAnswer } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Bildim' }), { detail: 0 });
    expect(onAnswer).toHaveBeenCalledWith(Rating.Good, true);
  });

  it('Enter answers nothing: only the learner knows', () => {
    const { onAnswer } = show();
    press('Enter');
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe('RatingBar: after a checked answer', () => {
  it.each([
    [Rating.Hard, 'hard'],
    [Rating.Good, 'good'],
  ] as const)('a right answer: "Devam" applies the result (%i), whatever the pace says', (suggested, name) => {
    const { onAnswer } = show({ suggested, knew: Rating.Easy });
    const go = screen.getByRole('button', { name: 'Devam' });
    expect(go).toHaveAttribute('data-rating', name);
    tap(go);
    expect(onAnswer.mock.calls).toEqual([[suggested, false]]);
    // Nothing left to judge.
    expect(screen.queryByRole('group', { name: 'Hatırladın mı?' })).toBeNull();
    // The result has a name, for the focus it takes.
    expect(screen.getByRole('group', { name: 'Sonuç' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bildim' })).toBeNull();
  });

  it('a right answer can be corrected: "Aslında bilemedim" is Tekrar', () => {
    const { onAnswer } = show({ suggested: Rating.Good });
    tap(screen.getByRole('button', { name: 'Aslında bilemedim' }));
    expect(onAnswer.mock.calls).toEqual([[Rating.Again, false]]);
  });

  it('a wrong answer: "Devam" is Tekrar, "Aslında bildim" is İyi, each on one tap', () => {
    const { onAnswer } = show({ suggested: Rating.Again, knew: Rating.Easy });
    tap(screen.getByRole('button', { name: 'Devam' }));
    expect(onAnswer).toHaveBeenLastCalledWith(Rating.Again, false);
    expect(screen.queryByRole('button', { name: 'Aslında bilemedim' })).toBeNull();
    tap(screen.getByRole('button', { name: 'Aslında bildim' }));
    expect(onAnswer).toHaveBeenLastCalledWith(Rating.Good, false);
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it('"neredeyse" can go either way: "Aslında bildim" raises it, "Aslında bilemedim" is Tekrar', () => {
    const { onAnswer } = show({ suggested: Rating.Hard, raise: Rating.Good });
    expect(screen.getAllByTestId('rating-correct').map((b) => b.textContent)).toEqual(['Aslında bildim', 'Aslında bilemedim']);
    tap(screen.getByRole('button', { name: 'Aslında bildim' }));
    tap(screen.getByRole('button', { name: 'Aslında bilemedim' }));
    expect(onAnswer.mock.calls).toEqual([[Rating.Good, false], [Rating.Again, false]]);
  });

  it('Enter goes on with the result', () => {
    const { onAnswer } = show({ suggested: Rating.Hard });
    press('Enter');
    expect(onAnswer.mock.calls).toEqual([[Rating.Hard, true]]);
  });

  it('Enter leaves a held key, a modifier, a text field and a focused button alone', () => {
    const { onAnswer } = show({ suggested: Rating.Again });
    press('Enter', { repeat: true });
    press('Enter', { ctrlKey: true });
    const field = document.body.appendChild(document.createElement('input'));
    press('Enter', {}, field);
    field.remove();
    // The browser clicks a focused button itself; "Devam" must not be applied on top of it.
    press('Enter', {}, screen.getByRole('button', { name: 'Aslında bildim' }));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('stops listening once it is gone (the next card must not be answered)', () => {
    const { onAnswer, unmount } = show({ suggested: Rating.Good });
    unmount();
    press('Enter');
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('says why a right answer counts as it does, only when there is a reason', () => {
    const { unmount } = show({ suggested: Rating.Hard, reason: 'Seçenekten bildin.' });
    expect(screen.getByTestId('rating-reason')).toHaveTextContent('Seçenekten bildin.');
    unmount();
    show({ suggested: Rating.Hard });
    expect(screen.queryByTestId('rating-reason')).toBeNull();
  });
});
