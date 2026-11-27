import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHero } from '../page-hero/page-hero';
import { REVEAL_SAFETY_MS, Reveal } from './reveal';

describe('Reveal', () => {
  it('renders its children with the reveal class and an index based delay', () => {
    render(
      <Reveal index={3} step={50}>
        <p>Chart card</p>
      </Reveal>,
    );
    const wrapper = screen.getByText('Chart card').parentElement as HTMLElement;
    expect(wrapper).toHaveClass('ui-reveal');
    expect(wrapper.style.getPropertyValue('--ui-delay')).toBe('150ms');
  });

  it('caps the stagger so a long list never waits more than a moment', () => {
    render(
      <Reveal index={100}>
        <p>Late</p>
      </Reveal>,
    );
    const wrapper = screen.getByText('Late').parentElement as HTMLElement;
    expect(wrapper.style.getPropertyValue('--ui-delay')).toBe('350ms');
  });
});

function stubMotion() {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('Reveal on view (v2.2)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('waits invisible until it intersects, then rises once and never replays', () => {
    stubMotion();
    let callback: IntersectionObserverCallback = () => undefined;
    const disconnect = vi.fn();
    class FakeObserver {
      constructor(
        cb: IntersectionObserverCallback,
        public options?: IntersectionObserverInit,
      ) {
        callback = cb;
        expect(options?.threshold).toEqual([0, 0.2]);
      }
      observe() {}
      disconnect = disconnect;
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    render(
      <Reveal>
        <p>Card</p>
      </Reveal>,
    );
    const wrapper = screen.getByText('Card').parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute('data-pending', 'true');
    act(() =>
      callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver),
    );
    expect(wrapper).not.toHaveAttribute('data-pending');
    expect(disconnect).toHaveBeenCalled();
    act(() =>
      callback(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    );
    expect(wrapper).not.toHaveAttribute('data-pending');
  });

  it('shows at once with reduced motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(
      <Reveal>
        <p>Card</p>
      </Reveal>,
    );
    expect(screen.getByText('Card').parentElement).not.toHaveAttribute('data-pending');
  });

  it('staggers the first 8 by 50 ms', () => {
    render(
      <Reveal index={7}>
        <p>Eighth</p>
      </Reveal>,
    );
    expect(
      (screen.getByText('Eighth').parentElement as HTMLElement).style.getPropertyValue(
        '--ui-delay',
      ),
    ).toBe('350ms');
  });
});

describe('Reveal never hides tall content (D54)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function fakeObserver() {
    const state: { callback: IntersectionObserverCallback } = { callback: () => undefined };
    class FakeObserver {
      constructor(cb: IntersectionObserverCallback) {
        state.callback = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    return state;
  }

  it('reveals an element taller than the viewport as soon as any part of it intersects', () => {
    stubMotion();
    const io = fakeObserver();
    render(
      <Reveal>
        <div style={{ height: '5000px' }}>Tall register</div>
      </Reveal>,
    );
    const wrapper = screen.getByText('Tall register').parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute('data-pending', 'true');
    // 900 px of a 5000 px block in view: ratio 0.18, below the old 0.2 threshold that never fired.
    act(() =>
      io.callback(
        [{ isIntersecting: true, intersectionRatio: 0.18 } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    );
    expect(wrapper).not.toHaveAttribute('data-pending');
  });

  it('is visible at once when it is already in view on mount', () => {
    stubMotion();
    fakeObserver();
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ top: 100, bottom: 5100, left: 0, right: 800, width: 800, height: 5000, x: 0, y: 100, toJSON: () => ({}) });
    render(
      <Reveal>
        <p>Above the fold</p>
      </Reveal>,
    );
    expect(screen.getByText('Above the fold').parentElement).not.toHaveAttribute('data-pending');
    rect.mockRestore();
  });

  it('shows the content after the safety timeout even if the observer never fires', () => {
    stubMotion();
    vi.useFakeTimers();
    fakeObserver();
    render(
      <Reveal>
        <p>Stuck</p>
      </Reveal>,
    );
    const wrapper = screen.getByText('Stuck').parentElement as HTMLElement;
    expect(wrapper).toHaveAttribute('data-pending', 'true');
    act(() => {
      vi.advanceTimersByTime(REVEAL_SAFETY_MS);
    });
    expect(wrapper).not.toHaveAttribute('data-pending');
  });
});

describe('PageHero', () => {
  it('shows the title as the page heading with subtitle, actions and content slots', () => {
    render(
      <PageHero title="Dashboard" subtitle="Project" actions={<button type="button">Act</button>}>
        <span>Tiles</span>
      </PageHero>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Project')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Act' })).toBeInTheDocument();
    expect(screen.getByText('Tiles')).toBeInTheDocument();
  });
});
