import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import '@/i18n';
import { Dialog } from './Dialog';

function Row() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        tide
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="tide sheet" />
    </>
  );
}

it('gives the focus back to the row that opened it (no trigger)', async () => {
  const user = userEvent.setup();
  render(<Row />);
  const row = screen.getByRole('button', { name: 'tide' });
  row.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('dialog', { name: 'tide sheet' })).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(row).toHaveFocus());
});
