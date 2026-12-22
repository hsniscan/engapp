// A short form is one word to the learner, two parts to the analysis (decision 0095).
import { fireEvent, render, screen } from '@testing-library/react';
import '@/i18n';
import { expect, it, vi } from 'vitest';
import { placeParts } from '@/domain/sentenceParts';
import { PickSentence } from './PickSentence';

it('"It\'s" is one stop; a tap anywhere on it gives both its parts', () => {
  const en = "It's raining.";
  const parts = placeParts(en, 'Yağmur yağıyor.', [
    { role: 's', en: ['It'], tr: [] },
    { role: 'v', en: ["'s raining"], tr: ['Yağmur yağıyor'] },
  ])!;
  const onPick = vi.fn();
  render(<PickSentence text={en} parts={parts} open={[]} mistaken={null} onPick={onPick} />);
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['It', 'raining']);
  expect(screen.getByTestId('pick-sentence')).toHaveTextContent(en);
  fireEvent.click(screen.getByText("'s"));
  fireEvent.click(screen.getByText('It'));
  fireEvent.keyDown(screen.getByText('It'), { key: 'Enter' });
  fireEvent.click(screen.getByText('raining'));
  expect(onPick.mock.calls).toEqual([[[0, 1], 'tap'], [[0, 1], 'tap'], [[0, 1], 'key'], [[1], 'tap']]);
});
