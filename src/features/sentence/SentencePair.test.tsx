import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { AnalysedSentence } from '@/domain/sentenceParts';
import { placeParts } from '@/domain/sentenceParts';
import '@/i18n';
import { ColouredSentence, PartLegend, SentencePair } from '.';

afterEach(cleanup);

const en = 'She was carrying an old notebook.';
const tr = 'Eski bir defter taşıyordu.';
const S: AnalysedSentence = {
  en,
  tr,
  parts: placeParts(en, tr, [
    { role: 's', en: ['She'], tr: [] },
    { role: 'v', en: ['was carrying'], tr: ['taşıyordu'] },
    { role: 'o', en: ['an old notebook'], tr: ['Eski bir defter'] },
  ]),
};
const part = (name: string) => screen.getByRole('button', { name });

describe('SentencePair', () => {
  it('names every part and gives partners the same colour', () => {
    render(<SentencePair sentence={S} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'She, Özne',
      'was carrying, Yüklem',
      'an old notebook, Nesne',
      'Eski bir defter, Nesne',
      'taşıyordu, Yüklem',
    ]);
    expect(part('an old notebook, Nesne')).toHaveClass('bg-part-o');
    expect(part('Eski bir defter, Nesne')).toHaveClass('bg-part-o');
    expect(screen.getByTestId('sentence-say')).toHaveTextContent('Bir parçaya dokun');
  });

  it('a tapped part keeps its colour with its partner, the rest lose theirs; again undoes it', async () => {
    const user = userEvent.setup();
    render(<SentencePair sentence={S} />);
    await user.click(part('taşıyordu, Yüklem'));
    expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual([
      'was carrying, Yüklem',
      'taşıyordu, Yüklem',
    ]);
    expect(part('was carrying, Yüklem')).toHaveClass('bg-part-v');
    expect(part('She, Özne')).not.toHaveClass('bg-part-s');
    const say = screen.getByTestId('sentence-say');
    expect(say).toHaveAttribute('aria-live', 'polite');
    expect(say).toHaveTextContent('Yüklem: Ne yaptı, ne oldu? Türkçesi: taşıyordu');
    await user.click(part('was carrying, Yüklem'));
    expect(screen.queryByRole('button', { pressed: true })).toBeNull();
    expect(part('She, Özne')).toHaveClass('bg-part-s');
  });

  it('says when Turkish leaves the part to the ending, by keyboard too', async () => {
    const user = userEvent.setup();
    render(<SentencePair sentence={S} />);
    await user.tab();
    expect(part('She, Özne')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('sentence-say')).toHaveTextContent(
      'Özne: Kim ya da ne? Türkçede söylenmiyor, eylemin ekinden anlaşılıyor.',
    );
    await user.keyboard(' ');
    expect(screen.getByTestId('sentence-say')).toHaveTextContent('Bir parçaya dokun');
  });

  it('keeps the Turkish out until asked, and says nothing of it', async () => {
    const user = userEvent.setup();
    render(<SentencePair sentence={S} showTr={false} />);
    expect(screen.queryByTestId('sentence-tr')).toBeNull();
    await user.click(part('She, Özne'));
    expect(screen.getByTestId('sentence-say').textContent).toBe('Özne: Kim ya da ne?');
  });

  it('without parts it is two plain sentences', () => {
    render(<SentencePair sentence={{ ...S, parts: null }} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByTestId('sentence-pair').textContent).toBe(en + tr);
    expect(screen.queryByTestId('sentence-say')).toBeNull();
  });
});

describe('ColouredSentence', () => {
  it('without a tap the parts are plain text that still says what they are', () => {
    render(<ColouredSentence text={tr} lang="tr" parts={S.parts} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByText('taşıyordu')).toHaveClass('bg-part-v');
    expect(screen.getByText('taşıyordu').textContent).toBe('taşıyordu, Yüklem');
  });

  it('gives each run and its place to renderRun', () => {
    const seen: [string, number][] = [];
    render(
      <ColouredSentence text={en} lang="en" parts={S.parts} renderRun={(x, at) => (seen.push([x, at]), x)} />,
    );
    for (const [x, at] of seen) expect(en.slice(at, at + x.length)).toBe(x);
    expect(seen.map(([x]) => x).join('')).toBe(en);
  });
});

it('the legend names the five jobs in words', () => {
  render(<PartLegend />);
  const items = within(screen.getByTestId('part-legend')).getAllByRole('listitem');
  expect(items.map((i) => i.textContent)).toEqual([
    'ÖzneKim ya da ne?',
    'YüklemNe yaptı, ne oldu?',
    'NesneNeyi, kimi, ne?',
    'Yer ve yönNerede, nereye, kime?',
    'Zaman ve durumNe zaman, nasıl?',
  ]);
});
