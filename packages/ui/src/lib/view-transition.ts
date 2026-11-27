import { useCallback } from 'react';
import { canAnimateRich } from './motion';

/**
 * View Transitions with a fallback (section 14.4.3). Shared elements: a name is set on the source just before the
 * transition, on the target just after the update, and removed from both at the end; one name per element, at most 4
 * per transition. No API, reduced motion or data-perf=low: `update()` runs directly (the drawer still slides, the
 * selected row keeps its tint).
 */

/** Shared-element names used across the app (section 14.4.3 table). */
export type SharedName =
  | 'ref'
  | 'status'
  | 'kpi-value'
  | 'kpi-chip'
  | 'file-name'
  | 'file-status'
  | 'project-code'
  | 'project-name'
  | 'review-count'
  | 'file-card';

export type SharedElements = Partial<Record<SharedName, Element | null | undefined>>;

export interface ViewTransitionOptions {
  /** Source elements, named before the snapshot of the old state. */
  from?: SharedElements;
  /** Target elements, looked up after the update has committed. */
  to?: () => SharedElements;
}

const MAX_SHARED = 4;

/** True when the browser has the API and rich motion is allowed. */
export function canViewTransition(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && canAnimateRich();
}

function name(elements: SharedElements | undefined): HTMLElement[] {
  const named: HTMLElement[] = [];
  for (const [key, el] of Object.entries(elements ?? {})) {
    if (!(el instanceof HTMLElement) || named.length >= MAX_SHARED) continue;
    el.style.setProperty('view-transition-name', key);
    named.push(el);
  }
  return named;
}

function unname(elements: HTMLElement[]): void {
  for (const el of elements) el.style.removeProperty('view-transition-name');
}

/** Runs `update` inside a View Transition when allowed, otherwise directly. Resolves when the transition has finished. */
export async function runViewTransition(
  update: () => void | Promise<void>,
  options: ViewTransitionOptions = {},
): Promise<void> {
  if (!canViewTransition()) {
    await update();
    return;
  }
  const sources = name(options.from);
  let targets: HTMLElement[] = [];
  const transition = document.startViewTransition(async () => {
    unname(sources);
    await update();
    targets = name(options.to?.());
  });
  try {
    // Rejects when the update throws, so the caller sees the error; `finished` itself never rejects.
    await transition.updateCallbackDone;
    await transition.finished;
  } finally {
    unname(sources);
    unname(targets);
  }
}

/** Hook form: a stable `run(update, options)`; fe-shell wraps router navigation with it. */
export function useViewTransition(): typeof runViewTransition {
  return useCallback((update, options) => runViewTransition(update, options), []);
}
