import { useEffect, useRef } from 'react';

/**
 * Moves the sequential focus starting point to the top of the document, as on a fresh load: the next Tab reaches the
 * skip link first. The body is made focusable only for the call, so nothing new becomes focusable or clickable.
 */
export function resetFocusStart(): void {
  const body = document.body;
  const had = body.getAttribute('tabindex');
  body.setAttribute('tabindex', '-1');
  body.focus({ preventScroll: true });
  if (had === null) body.removeAttribute('tabindex');
  else body.setAttribute('tabindex', had);
}

/** Focus was lost with the page that held it (the Sign in button is gone), not moved somewhere on purpose. */
function focusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected;
}

/**
 * A11Y-F1 (WCAG 2.4.3): after signing in (or changing a temporary password) the app replaces the sign-in screen
 * without a page load, and the browser would continue Tab from where the Sign in button was, past the skip link and
 * the whole side panel. When a bare screen gives way to the app and focus went with it, start again at the top.
 */
export function useFocusStartOnEnter(bare: boolean): void {
  const wasBare = useRef(bare);
  useEffect(() => {
    const entered = wasBare.current && !bare;
    wasBare.current = bare;
    if (entered && focusLost()) resetFocusStart();
  }, [bare]);
}
