import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Chip } from './Chip';

describe('Chip count', () => {
  it('shows large counts with thousands separators, like the rest of the app', () => {
    render(<Chip count={2390}>B1</Chip>);
    expect(screen.getByRole('button')).toHaveTextContent('B12.390');
  });

  it('leaves small counts and zero as they are', () => {
    render(
      <>
        <Chip count={352}>Fiil</Chip>
        <Chip count={0}>Zarf</Chip>
      </>,
    );
    expect(screen.getByRole('button', { name: /Fiil/ })).toHaveTextContent('Fiil352');
    expect(screen.getByRole('button', { name: /Zarf/ })).toHaveTextContent('Zarf0');
  });
});
