import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import '@/i18n';
import { describe, expect, it } from 'vitest';
import { TextField } from './TextField';

function Search({ type = 'search' }: { type?: string }) {
  const [q, setQ] = useState('');
  return (
    <>
      <TextField label="Kelime ara" type={type} value={q} onChange={(e) => setQ(e.target.value)} />
      <output>{q}</output>
    </>
  );
}

describe('TextField: our own × in a search field', () => {
  it('shows once there is text, empties the field through onChange and keeps the focus', () => {
    render(<Search />);
    const field = screen.getByRole('searchbox', { name: 'Kelime ara' });
    expect(screen.queryByRole('button')).toBeNull();
    fireEvent.change(field, { target: { value: 'give up' } });
    expect(screen.getByRole('status')).toHaveTextContent('give up');
    fireEvent.click(screen.getByRole('button', { name: 'Aramayı temizle' }));
    expect(field).toHaveValue('');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(field).toHaveFocus();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is not there in a plain text field', () => {
    render(<Search type="text" />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
