'use client';

import { Button } from '@innovo/ui';
import type { Decision } from '../hooks/use-deferred-decisions';
import { reviewMessages as m } from '../messages';

/** Bulk Accept / Reject inside the ui DataTable's floating selection bar (shown only after a selection, v4 §14.3). */
export function SelectionActions({ onDecide }: { onDecide: (decision: Decision) => void }) {
  return (
    <>
      <Button size="sm" icon="check" onClick={() => onDecide('ACCEPTED')}>
        {m.accept}
      </Button>
      <Button size="sm" variant="secondary" icon="x" onClick={() => onDecide('REJECTED')}>
        {m.reject}
      </Button>
    </>
  );
}
