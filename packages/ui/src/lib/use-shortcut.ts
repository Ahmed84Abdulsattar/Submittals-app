import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import {
  isApplePlatform,
  listShortcuts,
  parseShortcut,
  registerShortcut,
  subscribeShortcuts,
  type ShortcutInfo,
} from './shortcuts';

export interface ShortcutOptions {
  /** Default true. */
  enabled?: boolean;
  /** Fire while typing in a field (only for chords with mod, e.g. "mod+k"). Default: true for mod chords, else false. */
  allowInInputs?: boolean;
  /** Fire only while the focus (event target) is inside this element: table keys j / k / x, drawer [ / ]. */
  scope?: RefObject<HTMLElement | null>;
  /** Shown in the `?` shortcut sheet (`useShortcutList`). Omit to keep it out of the sheet. */
  description?: string;
  /** Sheet section, e.g. "Go to", "Tables", "Drawer". */
  group?: string;
}

/**
 * Registers a keyboard shortcut while mounted (section 14.5). `spec` is "mod+k", "/", "?", "g d", "j", "[" …; several
 * specs may share one handler. Ignored while typing in a field unless the chord has mod or `allowInInputs` is set.
 * The handler always sees the latest props (no re-register on every render).
 */
export function useShortcut(
  spec: string | readonly string[],
  handler: (e: KeyboardEvent) => void,
  options: ShortcutOptions = {},
): void {
  const { enabled = true, allowInInputs, scope, description, group } = options;
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  const key = typeof spec === 'string' ? spec : spec.join('\n');
  useEffect(() => {
    if (!enabled) return undefined;
    const removers = key.split('\n').map((one) => {
      const sequence = parseShortcut(one);
      return registerShortcut({
        spec: one,
        sequence,
        handler: (e) => latest.current(e),
        allowInInputs: allowInInputs ?? (sequence.length === 1 && sequence[0]?.mod === true),
        scope: scope ? () => scope.current : undefined,
        description,
        group,
      });
    });
    return () => removers.forEach((remove) => remove());
  }, [key, enabled, allowInInputs, scope, description, group]);
}

const serverList: readonly ShortcutInfo[] = [];

/** Every described shortcut currently registered, for the `?` sheet; updates as pages mount and unmount. */
export function useShortcutList(): readonly ShortcutInfo[] {
  return useSyncExternalStore(subscribeShortcuts, listShortcuts, () => serverList);
}

const noSubscribe = () => () => undefined;

/** macOS after hydration (labels ⌘), false on the server and the first client render (no hydration mismatch). */
export function useApplePlatform(): boolean {
  return useSyncExternalStore(noSubscribe, isApplePlatform, () => false);
}
