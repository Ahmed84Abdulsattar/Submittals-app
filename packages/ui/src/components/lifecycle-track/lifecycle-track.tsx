import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../../lib/cx';

export interface LifecycleNode {
  id: string;
  /** "Uploaded", "Read", "In use", "Replaced". */
  label: string;
  /** Formatted timestamp under the label ("19 Oct 09:00"); omitted for steps not reached. */
  time?: ReactNode;
}

export interface LifecycleTrackProps {
  nodes: readonly LifecycleNode[];
  /** The lit node (aqua ring). Nodes before it are done; after it, not reached. */
  current: string;
  /** Accessible name, e.g. "Life of MAT-log-v3.xlsx". */
  label: string;
  /** Dots only (the Files list's Status tooltip). */
  compact?: boolean;
  className?: string;
}

type NodeState = 'done' | 'current' | 'todo';

/**
 * Lifecycle track (section 14.3 File detail): `Uploaded → Read → In use → Replaced / Undone` on one line with
 * timestamps; the current node is lit (aqua ring, slate fill on light, aqua on dark). When `current` changes the light
 * travels along the line (420 ms --ease-move, a scaleX fill). Reduced motion: the new state at once.
 */
export function LifecycleTrack({ nodes, current, label, compact, className }: LifecycleTrackProps) {
  const at = Math.max(0, nodes.findIndex((n) => n.id === current));
  const progress = nodes.length > 1 ? at / (nodes.length - 1) : 0;
  const stateOf = (i: number): NodeState => (i < at ? 'done' : i === at ? 'current' : 'todo');
  return (
    <div style={{ '--track-progress': progress } as CSSProperties} className={cx('ui-track', className)}>
      <span aria-hidden="true" className="ui-track-line" />
      <span aria-hidden="true" className="ui-track-fill" />
      <ol aria-label={label} className={cx('relative m-0 flex list-none justify-between p-0', compact ? 'gap-3' : 'gap-4')}>
        {nodes.map((n, i) => (
        <li
          key={n.id}
          aria-current={i === at ? 'step' : undefined}
          className={cx('relative flex min-w-0 flex-col gap-1', i === 0 ? 'items-start' : i === nodes.length - 1 ? 'items-end' : 'items-center')}
        >
          <span className="ui-track-node" data-state={stateOf(i)} />
          <span className={cx(compact ? 'sr-only' : 'text-caption font-medium', i === at ? 'text-fg' : 'text-fg-muted')}>
            {n.label}
          </span>
          {!compact && n.time && <span className="text-xs text-fg-muted">{n.time}</span>}
        </li>
        ))}
      </ol>
    </div>
  );
}
