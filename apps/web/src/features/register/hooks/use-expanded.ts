'use client';

import { useCallback, useState } from 'react';

/** Which register rows have their revision ribbon open (inline expansion); local to the page, not in the URL. */
export function useExpanded(): { expanded: ReadonlySet<string>; toggle: (id: string) => void; set: (id: string, open: boolean) => void } {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const set = useCallback((id: string, open: boolean) => {
    setExpanded((current) => {
      if (current.has(id) === open) return current;
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const toggle = useCallback((id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return { expanded, toggle, set };
}
