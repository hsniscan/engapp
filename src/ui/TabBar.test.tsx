import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderRoute } from '@/test/ui';
import { buttonClasses } from './button-styles';
import { ProfileButton, SideRail, TabBar } from './TabBar';

const classes = (el: HTMLElement) => el.className.split(/\s+/);

describe('TabBar (ADR 0092)', () => {
  it('names the three places in words, in order, and marks the current one', () => {
    renderRoute(<TabBar isActive={(i) => i.to === '/decks'} />);
    const nav = screen.getByRole('navigation', { name: 'Ana gezinme' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Bugün', '/'],
      ['Kelimeler', '/decks'],
      ['Oku', '/oku'],
    ]);
    expect(links.map((l) => l.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    // The current place is the raised pill; the others are not.
    expect(classes(links[1]!)).toContain('bg-surface-raised');
    expect(classes(links[0]!)).not.toContain('bg-surface-raised');
  });

  it('the (+) opens the sheet and says whether it is open', () => {
    const onAdd = vi.fn();
    renderRoute(<TabBar isActive={() => false} onAdd={onAdd} addOpen />);
    const plus = screen.getByRole('button', { name: 'Ekle' });
    expect(plus).toHaveAttribute('aria-haspopup', 'dialog');
    expect(plus).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(plus);
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('the (+) is always the solid accent with its own label colour (review 2026-11-26 #6)', () => {
    for (const props of [{}, { addSection: true }, { addOpen: true }]) {
      const { unmount } = renderRoute(<TabBar isActive={() => false} {...props} />);
      const plus = screen.getByTestId('nav-add');
      expect(classes(plus)).toEqual(expect.arrayContaining(['bg-accent', 'text-accent-fg']));
      expect(classes(plus)).not.toContain('bg-accent-soft');
      if (props.addSection) expect(plus).toHaveAttribute('aria-current', 'page');
      else expect(plus).not.toHaveAttribute('aria-current');
      unmount();
    }
  });
});

describe('the way to Profil', () => {
  it('is a labelled round button at the top of the places on phones', () => {
    renderRoute(<ProfileButton />);
    const link = screen.getByRole('link', { name: 'Profil' });
    expect(link).toHaveAttribute('href', '/profile');
    expect(classes(link)).toContain('md:hidden');
  });

  it('is the last entry of the side rail, after "Ekle" and the three places', () => {
    renderRoute(<SideRail isActive={(i) => i.to === '/profile'} />);
    const nav = screen.getByRole('navigation', { name: 'Ana gezinme' });
    expect(within(nav).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      'Ekle',
      'Bugün',
      'Kelimeler',
      'Oku',
      'Profil',
    ]);
    expect(within(nav).getByRole('link', { name: 'Profil' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('buttonClasses wrap (review 2026-11-26 #10)', () => {
  it('keeps one line and a fixed height by default', () => {
    const c = buttonClasses({ size: 'md' }).split(' ');
    expect(c).toContain('whitespace-nowrap');
    expect(c).toContain('h-12');
  });

  it('lets the label wrap with a minimum height instead of a fixed one', () => {
    const c = buttonClasses({ size: 'md', wrap: true }).split(' ');
    expect(c).not.toContain('whitespace-nowrap');
    expect(c).not.toContain('h-12');
    expect(c).toEqual(expect.arrayContaining(['whitespace-normal', 'max-w-full', 'min-h-12']));
  });
});
