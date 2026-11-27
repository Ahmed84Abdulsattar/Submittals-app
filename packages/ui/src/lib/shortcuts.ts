/**
 * Keyboard shortcuts (v2-direction section 14.5): one document listener for every registered shortcut, so key
 * sequences ("g d") and single keys ("d", "j") never fire for the same key press. Pure parsing and matching here;
 * `useShortcut` (use-shortcut.ts) registers from React.
 *
 * Spec syntax: chords joined by "+", sequence steps separated by a space. `mod` is Ctrl on Windows / Linux and
 * Cmd on macOS. Examples: "mod+k", "/", "?", "g d", "shift+x", "Escape", "[".
 */

export interface Chord {
  key: string;
  mod: boolean;
  shift: boolean;
  alt: boolean;
}

export interface ShortcutEntry {
  sequence: readonly Chord[];
  spec: string;
  handler: (e: KeyboardEvent) => void;
  /** Fire while the focus is in an input, textarea, select or editable element. Default false. */
  allowInInputs: boolean;
  /** Fire only when the event target is inside this element. */
  scope?: () => HTMLElement | null;
  description?: string;
  group?: string;
}

/** Window in which the second key of a sequence must follow the first. */
export const SEQUENCE_TIMEOUT_MS = 1000;

const ALIASES: Record<string, string> = { esc: 'Escape', space: ' ', enter: 'Enter', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

function parseChord(text: string): Chord {
  // "+" alone (or a trailing "+") is the plus key itself.
  const parts = text === '+' ? ['+'] : text.split('+').filter(Boolean);
  const raw = parts.pop() ?? '';
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  const key = ALIASES[raw.toLowerCase()] ?? (raw.length === 1 ? raw.toLowerCase() : raw);
  return { key, mod: mods.has('mod') || mods.has('ctrl') || mods.has('cmd'), shift: mods.has('shift'), alt: mods.has('alt') };
}

export function parseShortcut(spec: string): Chord[] {
  return spec.trim().split(/\s+/).map(parseChord);
}

/** Letters compare case-insensitively and honour Shift; symbols ("?", "/", "[") ignore Shift (layouts differ). */
export function chordMatches(chord: Chord, e: KeyboardEvent): boolean {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key !== chord.key) return false;
  if ((e.ctrlKey || e.metaKey) !== chord.mod || e.altKey !== chord.alt) return false;
  const letter = /^[a-z]$/.test(chord.key);
  return letter || chord.key.length > 1 ? e.shiftKey === chord.shift : true;
}

/** True while the user is typing: shortcuts without `allowInInputs` stay quiet. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range'].includes(target.type);
  const role = target.getAttribute('role');
  return role === 'textbox' || role === 'combobox' || role === 'searchbox';
}

const entries = new Set<ShortcutEntry>();
const listeners = new Set<() => void>();
let pending: KeyboardEvent[] = [];
let pendingTimer: ReturnType<typeof setTimeout> | undefined;

function eligible(entry: ShortcutEntry, e: KeyboardEvent, typing: boolean): boolean {
  if (typing && !entry.allowInInputs) return false;
  if (!entry.scope) return true;
  const root = entry.scope();
  return !!root && e.target instanceof Node && root.contains(e.target);
}

function matchesPrefix(entry: ShortcutEntry, events: readonly KeyboardEvent[]): boolean {
  return events.length <= entry.sequence.length && events.every((ev, i) => chordMatches(entry.sequence[i] as Chord, ev));
}

function resetPending(): void {
  pending = [];
  if (pendingTimer !== undefined) clearTimeout(pendingTimer);
  pendingTimer = undefined;
}

/** Tries the key press as the next step of a pending sequence, then on its own. Returns true when handled. */
function dispatch(events: KeyboardEvent[], candidates: ShortcutEntry[]): boolean {
  const live = candidates.filter((c) => matchesPrefix(c, events));
  if (live.length === 0) return false;
  const e = events[events.length - 1] as KeyboardEvent;
  const done = live.find((c) => c.sequence.length === events.length);
  const longer = live.some((c) => c.sequence.length > events.length);
  // A longer sequence wins over a single key on the same first key only while it waits ("g" vs "g d").
  if (done && !longer) {
    resetPending();
    e.preventDefault();
    done.handler(e);
    return true;
  }
  resetPending();
  pending = events;
  pendingTimer = setTimeout(() => {
    resetPending();
    done?.handler(e);
  }, SEQUENCE_TIMEOUT_MS);
  return true;
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing || ['Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) return;
  const typing = isTypingTarget(e.target);
  const candidates = [...entries].filter((entry) => eligible(entry, e, typing));
  if (pending.length > 0 && dispatch([...pending, e], candidates)) return;
  resetPending();
  dispatch([e], candidates);
}

function notify(): void {
  for (const l of listeners) l();
}

/** Registers a shortcut; returns the function that removes it. */
export function registerShortcut(entry: ShortcutEntry): () => void {
  if (entries.size === 0) document.addEventListener('keydown', onKeyDown);
  entries.add(entry);
  notify();
  return () => {
    entries.delete(entry);
    if (entries.size === 0) {
      document.removeEventListener('keydown', onKeyDown);
      resetPending();
    }
    notify();
  };
}

export interface ShortcutInfo {
  spec: string;
  description: string;
  group?: string;
}

let snapshot: readonly ShortcutInfo[] = [];

/** The described shortcuts currently registered (for the `?` shortcut sheet). Stable between changes. */
export function listShortcuts(): readonly ShortcutInfo[] {
  return snapshot;
}

export function subscribeShortcuts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

listeners.add(() => {
  const seen = new Set<string>();
  snapshot = [...entries].flatMap((e) => {
    if (!e.description || seen.has(e.spec)) return [];
    seen.add(e.spec);
    return [{ spec: e.spec, description: e.description, group: e.group }];
  });
});

/** True on macOS / iOS (labels show the Command sign). False during SSR. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? nav.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Arrow glyphs are not in the bundled Poppins subset (section 14.2 c): words instead. */
const KEY_LABELS: Record<string, string> = { Escape: 'Esc', Enter: 'Enter', ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

/** Visible labels per step: "mod+k" → [["Ctrl", "K"]] on Windows, [["⌘", "K"]] on macOS; "g d" → [["G"], ["D"]]. */
export function shortcutLabels(spec: string, apple = false): string[][] {
  return parseShortcut(spec).map((c) => {
    const keys: string[] = [];
    if (c.mod) keys.push(apple ? '⌘' : 'Ctrl');
    if (c.alt) keys.push(apple ? '⌥' : 'Alt');
    if (c.shift) keys.push(apple ? '⇧' : 'Shift');
    keys.push(KEY_LABELS[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key));
    return keys;
  });
}

/** Plain-text form for tooltips and `aria-keyshortcuts`-like hints: "Ctrl+K", "G then D". */
export function shortcutText(spec: string, apple = false): string {
  return shortcutLabels(spec, apple)
    .map((step) => step.join('+'))
    .join(' then ');
}
