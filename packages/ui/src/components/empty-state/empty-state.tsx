import type { ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { ConcentricCircles } from './concentric-circles';

export interface EmptyStateProps {
  /** One 17 / 600 sentence of what is empty and why ("No submittals match these filters"). */
  title: string;
  description?: string;
  /** The one primary action (a Button), the real next step. */
  action?: ReactNode;
  /** At most one secondary action. */
  secondaryAction?: ReactNode;
  /** Extra content under the sentence, e.g. the active filter chips. */
  children?: ReactNode;
  /** The rings cropped at the surface's top-end corner (default true; omitted when another rings graphic shows). */
  graphic?: boolean;
  /** start (default, v4): start-aligned in the content column. center: the old centred panel (first-run pages only). */
  align?: 'start' | 'center';
  className?: string;
}

/**
 * Empty state v4 (section 14.5): never a centred icon inside an empty table. Start-aligned in the content column, the
 * brand rings cropped at the surface's top-end corner (160 px, slate 10 %, aqua 12 % on dark), one sentence, then one
 * primary and at most one secondary action.
 */
export function EmptyState(props: EmptyStateProps) {
  const { title, description, action, secondaryAction, children, graphic = true, align = 'start' } = props;
  const centre = align === 'center';
  return (
    <div
      className={cx(
        'ui-empty flex flex-col gap-2 px-4 py-8 sm:px-6',
        centre ? 'items-center text-center' : 'items-start text-start',
        props.className,
      )}
    >
      {graphic && <ConcentricCircles size={160} className="ui-empty-rings" />}
      <h3 className="relative m-0 max-w-prose text-lead font-semibold">{title}</h3>
      {description && <p className="relative m-0 max-w-prose text-sm text-fg-muted">{description}</p>}
      {children && <div className="relative">{children}</div>}
      {(action || secondaryAction) && (
        <div className="relative mt-2 flex flex-wrap items-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export interface EmptyLineProps {
  /** "No rows to review · every row was read". */
  children: ReactNode;
  className?: string;
}

/** A section that has nothing to show collapses into one line with a check (section 14.3 Rows to review). */
export function EmptyLine({ children, className }: EmptyLineProps) {
  return (
    <p className={cx('m-0 flex items-center gap-2 py-3 text-sm text-fg-muted', className)}>
      <Icon name="check-circle" size={20} className="shrink-0 text-approved" />
      <span>{children}</span>
    </p>
  );
}
