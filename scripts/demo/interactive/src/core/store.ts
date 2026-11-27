/**
 * In-memory store with change events. View state (theme, log, project filter) and the editable sample data (issues,
 * lessons, users, project status / target) live here. Edits are kept in localStorage when the browser allows it
 * (file:// in some browsers does not: everything still works, it just resets on reload).
 */
import type { LogType } from '@innovo/domain';
import { DATA_VERSION, freshData, type DemoData } from './data';

export type Theme = 'light' | 'dark';

export interface ViewState {
  theme: Theme;
  /** Log of the dashboards and the register filter default. */
  logType: LogType;
  /** Dashboard project filter: null = All projects. */
  projectId: string | null;
  /** Side panel collapsed (desktop). */
  navCollapsed: boolean;
}

export type ChangeKind = 'view' | 'data';
type Listener = (kind: ChangeKind) => void;

const KEY = 'innovo-demo:v1';
const listeners = new Set<Listener>();

function prefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

interface Saved {
  v?: number;
  view?: Partial<ViewState>;
  data?: DemoData;
}

function load(): Saved {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : {};
  } catch {
    return {};
  }
}

const saved = load();

const view: ViewState = {
  theme: prefersDark() ? 'dark' : 'light',
  logType: 'SD',
  projectId: null,
  navCollapsed: false,
  ...saved.view,
};

let data: DemoData = saved.v === DATA_VERSION && saved.data ? saved.data : freshData();

function persist(): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: DATA_VERSION, view, data } satisfies Saved));
  } catch {
    // Storage unavailable (private mode, file:// policy): the demo keeps working in memory.
  }
}

function emit(kind: ChangeKind): void {
  persist();
  for (const fn of [...listeners]) fn(kind);
}

export const store = {
  get view(): Readonly<ViewState> {
    return view;
  },
  get data(): DemoData {
    return data;
  },
  /** Changes view state (theme, log, project filter) and notifies listeners with 'view'. */
  setView(patch: Partial<ViewState>): void {
    Object.assign(view, patch);
    emit('view');
  },
  /** Mutates the sample data in place, then notifies listeners with 'data'. */
  update(mutate: (d: DemoData) => void): void {
    mutate(data);
    emit('data');
  },
  /** Back to the original sample data (view state kept). */
  reset(): void {
    data = freshData();
    emit('data');
  },
  on(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

let counter = 0;
/** Id for records created in the demo. */
export const newId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${(counter += 1).toString(36)}`;
