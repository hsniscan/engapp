import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import type { CardView } from '@/data';
import { answerRound, currentCard, type PracticeRound, startRound } from '@/domain/practice';
import { manualClock } from '@/test/clock';
import { PracticeSummary } from './PracticeSummary';

// Vitest runs without globals, so testing-library cannot register its own cleanup.
afterEach(cleanup);

const clock = manualClock();

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;

const view = (card: string, note: string, term: string, meaning: string) =>
  [
    card,
    { card: { id: card }, note: { id: note, term }, sense: { meaning_tr: meaning }, senses: [] },
  ] as unknown as [string, CardView];

/** Every card of the round; the ones in `missed` are not known the first time. */
function play(cards: string[], missed: string[]): PracticeRound {
  let r = startRound(cards);
  const seen = new Set<string>();
  for (let next = currentCard(r); next !== null; next = currentCard(r)) {
    const id = next.card_id;
    r = answerRound(r, missed.includes(id) && !seen.has(id) ? 'unknown' : 'known');
    seen.add(id);
  }
  return r;
}

function show(cards: string[], missed: string[]) {
  const views = new Map([
    view('a', 'n1', 'reluctant', 'isteksiz'),
    view('b', 'n2', 'barely', 'zar zor'),
    view('c', 'n2', 'barely', 'zar zor'),
  ]);
  render(
    <MemoryRouter initialEntries={['/practice']}>
      <Where />
      <PracticeSummary
        round={play(cards, missed)}
        views={views}
        timeMs={65_000}
        params={{ source: 'hard', size: 10, tag: null }}
      />
    </MemoryRouter>,
  );
}

it('the night end screen: headline with focus, the recall sentence, each hard word once', () => {
  show(['a', 'b', 'c'], ['b', 'c']);
  expect(screen.getByRole('heading', { level: 1, name: /^Pratik\s+bitti$/ })).toHaveFocus();
  expect(screen.getByTestId('summary-words')).toHaveTextContent("3 kelimenin 1'ini ilk seferde bildin.");
  expect(screen.getByTestId('summary-quiet')).toHaveTextContent('1 dk · Takvim ve seri değişmedi');
  expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(['barelyzar zor']);
  expect(screen.getByRole('link', { name: 'Bitir' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: 'Biraz daha çalış' })).toHaveAttribute('href', '/study/more');
  expect(screen.getByRole('button', { name: 'Bir tur daha' })).toBeInTheDocument();
});

it('everything known: no list of hard words', () => {
  show(['a', 'b'], []);
  expect(screen.getByTestId('summary-words')).toHaveTextContent('Hepsini ilk seferde bildin.');
  expect(screen.queryByTestId('summary-hard-words')).toBeNull();
});

it('nothing known at first: no "0 bildin"', () => {
  show(['a', 'b'], ['a', 'b']);
  expect(screen.getByTestId('summary-words')).toHaveTextContent('2 kelime çalıştın.');
});

it('the second tap of a double tap on the last answer presses no button', () => {
  show(['a', 'b'], []);
  clock.skip(250);
  fireEvent.click(screen.getByRole('link', { name: 'Bitir' }));
  fireEvent.click(screen.getByRole('link', { name: 'Biraz daha çalış' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/practice');
  clock.skip(150);
  fireEvent.click(screen.getByRole('link', { name: 'Biraz daha çalış' }));
  expect(screen.getByTestId('where')).toHaveTextContent('/study/more');
});
