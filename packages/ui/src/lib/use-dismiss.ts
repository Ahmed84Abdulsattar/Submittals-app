import { useEffect, useRef, type RefObject } from 'react';

type Part = RefObject<HTMLElement | null>;

/** A dropdown list opened from inside a popover is drawn at the end of the page: a press in it is a press inside. */
function inListOf(root: HTMLElement, target: Node): boolean {
  return [...root.querySelectorAll('[aria-expanded="true"][aria-controls]')].some((field) =>
    document.getElementById(field.getAttribute('aria-controls') ?? '')?.contains(target),
  );
}

const holds = (part: Part, target: Node): boolean =>
  part.current !== null && (part.current.contains(target) || inListOf(part.current, target));

/** The button that opened the popover: the first part itself, or the button in it that says it is expanded. */
function opener({ current }: Part): HTMLElement | null {
  if (current === null || current.matches('button')) return current;
  return current.querySelector<HTMLElement>('button[aria-expanded]');
}

/**
 * Closes an open popover on Escape (the focus goes back to the button that opened it) and on a press outside it.
 * `parts` are the elements that belong to it, the one with its button first; a portalled panel is a part of its own.
 */
export function useDismiss(open: boolean, close: () => void, ...parts: readonly [Part, ...Part[]]): void {
  const latest = useRef({ close, parts });
  useEffect(() => {
    latest.current = { close, parts };
  });
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      latest.current.close();
      opener(latest.current.parts[0])?.focus();
    };
    const onPress = (e: PointerEvent) => {
      if (!latest.current.parts.some((part) => holds(part, e.target as Node))) latest.current.close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);
}
