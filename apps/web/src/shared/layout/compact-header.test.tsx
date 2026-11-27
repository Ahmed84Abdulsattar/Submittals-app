import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompactHeader } from './compact-header';

vi.mock('next/navigation', () => ({ usePathname: () => '/import/files' }));

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observed: Callback | null = null;

class FakeObserver {
  constructor(callback: Callback) {
    observed = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  observed = null;
});

/** The title scrolled out above the viewport (or back in). */
const scrolledPast = (past: boolean) =>
  act(() => observed?.([{ isIntersecting: !past, boundingClientRect: { top: past ? -40 : 20 } as DOMRect }]));

function renderPage(page: React.ReactNode) {
  return render(
    <>
      <CompactHeader />
      <main id="main">{page}</main>
    </>,
  );
}

describe('CompactHeader', () => {
  it('shows the page title in its own bar once the h1 has scrolled out, hidden from screen readers', () => {
    renderPage(<h1>Files</h1>);
    const title = screen.getByTestId('compact-title');
    expect(title.textContent).toBe('Files');
    expect(title.getAttribute('aria-hidden')).toBe('true');
    expect(title.dataset.shown).toBe('false');
    scrolledPast(true);
    expect(title.dataset.shown).toBe('true');
    expect(screen.getByTestId('compact-bar').dataset.shown).toBe('true');
    scrolledPast(false);
    expect(title.dataset.shown).toBe('false');
  });

  it('does not count a title below the viewport as scrolled past', () => {
    renderPage(<h1>Files</h1>);
    act(() => observed?.([{ isIntersecting: false, boundingClientRect: { top: 900 } as DOMRect }]));
    expect(screen.getByTestId('compact-title').dataset.shown).toBe('false');
  });

  it("goes into the sticky toolbar's slot when the page has one", () => {
    renderPage(
      <>
        <h1>Register</h1>
        <div className="glass-sticky">
          <span data-compact-slot data-testid="slot" />
        </div>
      </>,
    );
    expect(screen.queryByTestId('compact-bar')).toBeNull();
    expect(screen.getByTestId('slot').textContent).toBe('Register');
  });

  it('stays out of the way of a sticky toolbar without a slot', () => {
    renderPage(
      <>
        <h1>Dashboard</h1>
        <div className="glass-sticky">filters</div>
      </>,
    );
    expect(screen.queryByTestId('compact-title')).toBeNull();
  });

  it('finds an h1 rendered after the data arrives', async () => {
    const { rerender } = renderPage(<p>Loading</p>);
    expect(screen.queryByTestId('compact-title')).toBeNull();
    rerender(
      <>
        <CompactHeader />
        <main id="main">
          <h1>File detail</h1>
        </main>
      </>,
    );
    expect((await screen.findByTestId('compact-title')).textContent).toBe('File detail');
  });
});
