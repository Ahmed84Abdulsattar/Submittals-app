import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PanelLink } from './panel-link';
import { PENDING_LIMIT_MS, RouteTransitionProvider, internalTarget, useNavigate } from './route-transition';

let pathname = '/import/files';
const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push, prefetch: vi.fn() }) }));

type StartViewTransition = (update: () => Promise<void>) => {
  updateCallbackDone: Promise<void>;
  finished: Promise<void>;
};
let started = 0;

/** A browser with View Transitions and no reduced motion; the update runs at once, like the real API. */
function allowTransitions() {
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  const start: StartViewTransition = (update) => {
    started += 1;
    const done = update();
    return { updateCallbackDone: done, finished: done };
  };
  Object.assign(document, { startViewTransition: start });
}

const original = window.matchMedia;
beforeEach(() => {
  started = 0;
  window.history.replaceState(null, '', '/import/files');
});
afterEach(() => {
  cleanup();
  push.mockReset();
  window.matchMedia = original;
  Reflect.deleteProperty(document, 'startViewTransition');
  pathname = '/import/files';
});

function Row() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate('/import/files/f1')}>
      open
    </button>
  );
}

describe('internalTarget', () => {
  const click = (href: string, init: MouseEventInit = {}, attrs: Record<string, string> = {}) => {
    const a = document.createElement('a');
    a.href = href;
    Object.entries(attrs).forEach(([k, v]) => a.setAttribute(k, v));
    document.body.append(a);
    const event = new MouseEvent('click', { bubbles: true, button: 0, ...init });
    Object.defineProperty(event, 'target', { value: a });
    const target = internalTarget(event);
    a.remove();
    return target;
  };

  it('takes plain clicks on in-app links to another page', () => {
    expect(click('/submittals?project=p1')).toBe('/submittals?project=p1');
  });

  it('leaves new tabs, modified and non-primary clicks, downloads, other sites and the same page alone', () => {
    expect(click('/submittals', { ctrlKey: true })).toBeNull();
    expect(click('/submittals', { metaKey: true })).toBeNull();
    expect(click('/submittals', { shiftKey: true })).toBeNull();
    expect(click('/submittals', { altKey: true })).toBeNull();
    expect(click('/submittals', { button: 1 })).toBeNull();
    expect(click('/import/files#review')).toBeNull();
    expect(click('/api/projects/p1/attachments/a1')).toBeNull();
    expect(click('/files/drawing.pdf')).toBeNull();
    expect(click('/submittals', {}, { target: '_blank' })).toBeNull();
    expect(click('/report.xlsx', {}, { download: '' })).toBeNull();
    expect(click('https://example.org/x')).toBeNull();
    expect(click('/import/files?page=2')).toBeNull();
  });

  it('leaves events another handler already took', () => {
    const a = document.createElement('a');
    a.href = '/submittals';
    document.body.append(a);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(event, 'target', { value: a });
    event.preventDefault();
    expect(internalTarget(event)).toBeNull();
    a.remove();
  });

  it('takes a hash link to another page', () => {
    expect(click('/import/files/f1#review')).toBe('/import/files/f1#review');
  });
});

describe('RouteTransitionProvider', () => {
  it('navigates directly when View Transitions are not available', async () => {
    render(<RouteTransitionProvider><Row /></RouteTransitionProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(push).toHaveBeenCalledWith('/import/files/f1');
    expect(started).toBe(0);
  });

  it('runs the navigation inside a View Transition that ends when the new route has committed', async () => {
    allowTransitions();
    const { rerender } = render(<RouteTransitionProvider><Row /></RouteTransitionProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(started).toBe(1);
    expect(push).toHaveBeenCalledWith('/import/files/f1');
    pathname = '/import/files/f1';
    await act(async () => rerender(<RouteTransitionProvider><Row /></RouteTransitionProvider>));
  });

  it('takes over in-app link clicks so Next does not navigate twice', () => {
    allowTransitions();
    render(
      <RouteTransitionProvider>
        <a href="/submittals">Register</a>
      </RouteTransitionProvider>,
    );
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole('link', { name: 'Register' }).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(push).toHaveBeenCalledWith('/submittals');
    expect(started).toBe(1);
  });
});

describe('pending navigation', () => {
  const bar = () => screen.queryByRole('progressbar', { name: 'Loading the page' });

  it('starts the bar where the side panel ends, so the slate bar is never drawn on the slate panel', () => {
    render(<RouteTransitionProvider progressOffset="lg:ms-[72px] xl:ms-[248px]"><Row /></RouteTransitionProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const classes = bar()?.className.split(' ') ?? [];
    expect(classes).toEqual(expect.arrayContaining(['fixed', 'inset-x-0', 'lg:ms-[72px]', 'xl:ms-[248px]']));
  });

  it('shows the progress bar from the navigate call until the new page has committed', async () => {
    const { rerender } = render(<RouteTransitionProvider><Row /></RouteTransitionProvider>);
    expect(bar()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(bar()).not.toBeNull();
    // Visible on the slate top bar below 1024 px (aqua), slate only over the light page above it.
    const fill = bar()?.firstElementChild?.className ?? '';
    expect(fill).toContain('bg-aqua');
    expect(fill).toContain('lg:bg-primary');
    // No side panel was named, so the bar spans the window.
    expect(bar()?.className).not.toContain('ms-[');
    pathname = '/import/files/f1';
    await act(async () => rerender(<RouteTransitionProvider><Row /></RouteTransitionProvider>));
    expect(bar()).toBeNull();
  });

  it('shows it at once for a plain link click that Next navigates itself (no View Transitions)', () => {
    render(
      <RouteTransitionProvider>
        <a href="/submittals">Register</a>
      </RouteTransitionProvider>,
    );
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      screen.getByRole('link', { name: 'Register' }).dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(bar()).not.toBeNull();
  });

  it('gives up after the time limit when the page never commits', () => {
    vi.useFakeTimers();
    try {
      render(<RouteTransitionProvider><Row /></RouteTransitionProvider>);
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      expect(bar()).not.toBeNull();
      act(() => vi.advanceTimersByTime(PENDING_LIMIT_MS));
      expect(bar()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks the clicked side panel link while its page is on its way', () => {
    render(
      <RouteTransitionProvider>
        <PanelLink href="/submittals?project=p1">Register</PanelLink>
      </RouteTransitionProvider>,
    );
    const link = screen.getByRole('link', { name: 'Register' });
    expect(link.hasAttribute('data-route-pending')).toBe(false);
    fireEvent.click(link);
    expect(link.hasAttribute('data-route-pending')).toBe(true);
    expect(link.getAttribute('aria-busy')).toBe('true');
  });
});
