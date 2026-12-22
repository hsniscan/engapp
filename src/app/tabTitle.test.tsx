// The browser tab says what the page's heading says (audit 2026-12-22 #20).
import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { installDomPolyfills } from '@/test/ui';
import { PageFrame, TooltipProvider } from '@/ui';
import { RootLayout, type RouteHandle } from './RootLayout';

describe('tab title', () => {
  it("is the page heading; the route's own name where the page gives none", async () => {
    installDomPolyfills();
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <RootLayout />,
          children: [
            { index: true, element: <p>home</p>, handle: { title: 'home' } satisfies RouteHandle },
            {
              path: 'decks/:id',
              element: <PageFrame title="Toplantı kelimeleri">deck</PageFrame>,
              handle: { title: 'deck' } satisfies RouteHandle,
            },
            {
              path: 'profile',
              element: (
                <PageFrame title="Ayşe" tabTitle="Profil">
                  me
                </PageFrame>
              ),
            },
          ],
        },
      ],
      { initialEntries: ['/decks/1'] },
    );
    render(
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>,
    );
    expect(await screen.findByText('deck')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Toplantı kelimeleri · Engapp'));
    await act(() => router.navigate('/'));
    await waitFor(() => expect(document.title).toBe('Bugün · Engapp'));
    await act(() => router.navigate('/profile'));
    await waitFor(() => expect(document.title).toBe('Profil · Engapp'));
  });
});
