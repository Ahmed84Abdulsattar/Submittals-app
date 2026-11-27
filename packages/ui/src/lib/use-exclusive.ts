import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Brand rule: only one concentric-circle graphic is visible at a time. Mounted users queue here and
 * only the oldest one is "visible". Server render and first paint show nothing (decorative only).
 */
const queue: number[] = [];
const listeners = new Set<() => void>();
let counter = 0;

function emit(): void {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useExclusiveSlot(): boolean {
  const [id] = useState(() => (counter += 1));
  useEffect(() => {
    queue.push(id);
    emit();
    return () => {
      queue.splice(queue.indexOf(id), 1);
      emit();
    };
  }, [id]);
  const first = useSyncExternalStore(
    subscribe,
    () => queue[0],
    () => undefined,
  );
  return first === id;
}
