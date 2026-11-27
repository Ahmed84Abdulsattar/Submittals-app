import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('hidden'),
  );
}

/** Keeps Tab / Shift+Tab inside `root` by wrapping focus at both ends. */
function wrapTab(e: KeyboardEvent, root: HTMLElement): void {
  const items = focusables(root);
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    e.preventDefault();
    return;
  }
  const at = document.activeElement;
  if (e.shiftKey && (at === first || at === root)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}

/** One document listener serves every active trap; only the top-most (latest) trap reacts. */
interface Trap {
  root: HTMLElement;
  escape: () => void;
}
const stack: Trap[] = [];

function onDocumentKeyDown(e: KeyboardEvent): void {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    top.escape();
  } else if (e.key === 'Tab') {
    wrapTab(e, top.root);
  }
}

function push(trap: Trap): void {
  if (stack.length === 0) document.addEventListener('keydown', onDocumentKeyDown);
  stack.push(trap);
}

function remove(trap: Trap): void {
  const i = stack.indexOf(trap);
  if (i >= 0) stack.splice(i, 1);
  if (stack.length === 0) document.removeEventListener('keydown', onDocumentKeyDown);
}

/**
 * While `active`: moves focus into `container`, keeps Tab / Shift+Tab inside it, calls `onEscape`
 * on Escape and returns focus to the previously focused element when it deactivates.
 * Traps nest: only the most recently activated one handles keys.
 */
export function useFocusTrap(
  container: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void,
): void {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });

  useEffect(() => {
    const root = container.current;
    if (!active || !root) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (focusables(root)[0] ?? root).focus();

    const trap: Trap = { root, escape: () => escape.current?.() };
    push(trap);
    return () => {
      remove(trap);
      previous?.focus();
    };
  }, [active, container]);
}
