import type { FileDetail, ImportHistoryEntry } from '@innovo/contracts';
import { lifecycleMessages as m } from '../messages';

/**
 * The file's life as a track (v4 §14.3 "Signature: lifecycle track"): Uploaded → Read → In use → Replaced / Undone.
 * A waiting file stops at "Waiting for you", a refused one at "Refused". Times come from the file and its history;
 * a node without a known time shows none (the API does not say when a file was replaced).
 */
export type LifecycleNodeId = 'uploaded' | 'read' | 'in-use' | 'waiting' | 'refused' | 'replaced' | 'undone' | 'later';
export type LifecycleState = 'past' | 'current' | 'future';

export interface LifecycleNode {
  id: LifecycleNodeId;
  label: string;
  /** ISO time, or null when not known. */
  at: string | null;
  state: LifecycleState;
}

const firstAt = (history: readonly ImportHistoryEntry[], outcome?: ImportHistoryEntry['outcome']): string | null => {
  const entries = outcome === undefined ? history : history.filter((h) => h.outcome === outcome);
  return [...entries].sort((a, b) => a.at.localeCompare(b.at))[0]?.at ?? null;
};

const lastAt = (history: readonly ImportHistoryEntry[], outcome: ImportHistoryEntry['outcome']): string | null =>
  [...history.filter((h) => h.outcome === outcome)].sort((a, b) => b.at.localeCompare(a.at))[0]?.at ?? null;

type Step = Omit<LifecycleNode, 'state'>;

function stepsOf(file: FileDetail): { steps: Step[]; current: number } {
  const uploaded: Step = { id: 'uploaded', label: m.uploaded, at: file.uploadedAt };
  const read: Step = { id: 'read', label: m.read, at: firstAt(file.history) };
  const inUse: Step = { id: 'in-use', label: m.inUse, at: firstAt(file.history, 'IMPORTED') };
  switch (file.status) {
    case 'REFUSED':
      return { steps: [uploaded, { id: 'refused', label: m.refused, at: lastAt(file.history, 'REFUSED') }], current: 1 };
    case 'WAITING':
      return { steps: [uploaded, read, { id: 'waiting', label: m.waiting, at: lastAt(file.history, 'WAITING') }], current: 2 };
    case 'IN_USE':
      return { steps: [uploaded, read, inUse, { id: 'later', label: m.later, at: null }], current: 2 };
    case 'REPLACED':
      return { steps: [uploaded, read, inUse, { id: 'replaced', label: m.replaced, at: null }], current: 3 };
    case 'UNDONE':
      return { steps: [uploaded, read, inUse, { id: 'undone', label: m.undone, at: lastAt(file.history, 'UNDONE') }], current: 3 };
  }
}

export function lifecycleOf(file: FileDetail): LifecycleNode[] {
  const { steps, current } = stepsOf(file);
  return steps.map((step, i) => ({ ...step, state: i < current ? 'past' : i === current ? 'current' : 'future' }));
}
