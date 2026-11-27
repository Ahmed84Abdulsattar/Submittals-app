import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFocusStartOnEnter } from './focus-start';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The shell in miniature: the skip link first, then the sign-in button (bare) or the app's first control. */
function Shell({ bare }: { bare: boolean }) {
  useFocusStartOnEnter(bare);
  return (
    <>
      <a href="#main">Skip to main content</a>
      {/* Distinct keys: the sign-in button is removed (as on the real page), not reused for the app's control. */}
      {bare ? (
        <button key="sign-in" type="button">
          Sign in
        </button>
      ) : (
        <button key="log-switch" type="button">
          Shop Drawings
        </button>
      )}
    </>
  );
}

const bodyFocus = () => vi.spyOn(document.body, 'focus');

describe('focus start after sign-in (A11Y-F1, WCAG 2.4.3)', () => {
  it('starts again at the top of the document when the sign-in screen gives way to the app', () => {
    const { rerender, getByRole } = render(<Shell bare />);
    getByRole('button', { name: 'Sign in' }).focus();
    const focus = bodyFocus();
    rerender(<Shell bare={false} />);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(document.body);
    // Focusable only for the call: nothing new is left in the Tab order or clickable.
    expect(document.body.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves focus alone when it is still on something on the page', () => {
    const { rerender, getByRole } = render(<Shell bare />);
    getByRole('link', { name: 'Skip to main content' }).focus();
    const focus = bodyFocus();
    rerender(<Shell bare={false} />);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(getByRole('link', { name: 'Skip to main content' }));
  });

  it('does nothing on a navigation inside the app or on a fresh load of a page', () => {
    const focus = bodyFocus();
    const { rerender } = render(<Shell bare={false} />);
    rerender(<Shell bare={false} />);
    expect(focus).not.toHaveBeenCalled();
  });
});
