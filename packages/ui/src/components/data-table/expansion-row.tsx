import { useEffect, useState, type ReactNode } from 'react';
import { canAnimate } from '../../lib/motion';
import { useStackRole } from './stack';

/** Grid rows 0fr -> 1fr in 320 ms --ease-move (data-table.css); the row stays mounted while it closes. */
const CLOSE_MS = 320;

function useExpandPresence(expanded: boolean): { mounted: boolean; open: boolean } {
  const [animate] = useState(canAnimate);
  const [mounted, setMounted] = useState(expanded);
  const [open, setOpen] = useState(expanded && !animate);
  if (expanded && !mounted) setMounted(true);
  if (!animate && mounted !== expanded) setMounted(expanded);
  if (!animate && open !== expanded) setOpen(expanded);
  useEffect(() => {
    if (!animate) return undefined;
    if (expanded) {
      const frame = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(frame);
    }
    const close = requestAnimationFrame(() => setOpen(false));
    const timer = window.setTimeout(() => setMounted(false), CLOSE_MS);
    return () => {
      cancelAnimationFrame(close);
      window.clearTimeout(timer);
    };
  }, [expanded, animate]);
  return { mounted, open };
}

export interface ExpansionRowProps {
  id: string;
  expanded: boolean;
  colSpan: number;
  children: ReactNode;
}

/** The inline expansion under a row (section 14.3 revision ribbon): one full-width cell that opens by grid rows. */
export function ExpansionRow({ id, expanded, colSpan, children }: ExpansionRowProps) {
  const { mounted, open } = useExpandPresence(expanded);
  const rowRole = useStackRole('row');
  const cellRole = useStackRole('cell');
  if (!mounted) return null;
  return (
    <tr id={id} role={rowRole} className="ui-expansion-row" data-flip-key={`${id}-x`}>
      <td role={cellRole} colSpan={colSpan} className="border-b border-row p-0">
        <div className="ui-expand" data-open={open}>
          <div className="ui-expand__inner">
            <div className="px-4 py-3">{children}</div>
          </div>
        </div>
      </td>
    </tr>
  );
}
