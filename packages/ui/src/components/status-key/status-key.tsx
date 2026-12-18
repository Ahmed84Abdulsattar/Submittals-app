import { useId, useRef, useState } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useDismiss } from '../../lib/use-dismiss';
import { StatusChip } from '../status-chip/status-chip';

export interface StatusKeyItem {
  /** Status letter ("A", "UR"). */
  code: string;
  /** Meaning from the project's code list (data), e.g. "Approved as noted". */
  description: string;
}

export interface StatusKeyProps {
  /** The codes to explain, in the order to show them (A B C D E UR NS TR). Project data from the API. */
  items: readonly StatusKeyItem[];
  /** Button text (default "Key"). */
  label?: string;
  className?: string;
}

/**
 * "Key" button with a popover that lists every status letter with its colour chip and meaning (the legends show
 * letters only, so new users learn them here). Works by click, tap and keyboard; Esc or an outside tap closes it.
 */
export function StatusKey({ items, label = 'Key', className }: StatusKeyProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useDismiss(open, () => setOpen(false), root);
  return (
    <div ref={root} className={cx('relative inline-flex', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="ui-focus ui-press ui-raise inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-edge-tint bg-tint px-4 text-sm font-medium text-fg hover:bg-tint-hover active:bg-tint-press"
      >
        <Icon name="info" size={16} />
        {label}
      </button>
      <div
        id={panelId}
        hidden={!open}
        style={{
          transformOrigin: 'top right',
          animation: 'ui-popover var(--motion-popover) var(--ease-panel)',
        }}
        className="ui-motion absolute inset-e-0 top-full z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] glass-overlay rounded-xl p-3 text-fg"
      >
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {items.map((item) => (
            <li key={item.code} className="flex items-center gap-3">
              <StatusChip code={item.code} description={item.description} />
              <span>{item.description}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
