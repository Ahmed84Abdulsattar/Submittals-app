import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { formatDays } from '../../lib/format';
import { StatusChip } from '../status-chip/status-chip';

export interface RibbonRevision {
  /** Revision number as in the log ("0", "1"). */
  rev: string;
  /** Consultant code or calculated status ("C", "B", "UR"). */
  code: string;
  /** Meaning of the code (tooltip, accessible name). Project data. */
  description?: string;
  /** Days in review for this revision, from packages/domain. */
  days?: number | null;
  /** The latest revision (L): its chip is ringed. */
  latest?: boolean;
  /** Vertical ribbon only: dates and the consultant response ref, already formatted. */
  detail?: ReactNode;
}

export interface RevisionRibbonProps {
  revisions: readonly RibbonRevision[];
  /** horizontal: the inline row expansion of the register; vertical: the drawer's Revisions tab. */
  orientation?: 'horizontal' | 'vertical';
  /** Accessible name, e.g. "Revisions of ARC-0023". */
  label: string;
  className?: string;
}

function Node({ r, vertical }: { r: RibbonRevision; vertical: boolean }) {
  return (
    <li className={cx('flex min-w-0 shrink-0 gap-2', vertical ? 'items-start' : 'items-center')}>
      <span className="text-caption font-semibold">R{r.rev}</span>
      <StatusChip
        code={r.code}
        description={r.description}
        size="sm"
        className={cx(r.latest && 'ui-ribbon-latest')}
      />
      {r.days !== undefined && r.days !== null && <span className="text-caption text-fg-muted">{formatDays(r.days)}</span>}
      {r.latest && <span className="sr-only">(latest)</span>}
      {vertical && r.detail && <span className="text-caption text-fg-muted">{r.detail}</span>}
    </li>
  );
}

/**
 * Revision ribbon (section 14.3): `R0 ● C 21 d ── R1 ● B 9 d`. Chips are joined by a 1 px line that draws from the
 * start, 240 ms each in order; the latest chip is ringed. Revision history shows every revision (Q6); KPIs still count
 * the latest only (they come from packages/domain, never from this list).
 */
export function RevisionRibbon({ revisions, orientation = 'horizontal', label, className }: RevisionRibbonProps) {
  const vertical = orientation === 'vertical';
  return (
    <ol
      aria-label={label}
      className={cx(
        'm-0 flex list-none p-0',
        vertical ? 'ui-ribbon-vertical flex-col' : 'min-w-0 flex-wrap items-center gap-y-2',
        className,
      )}
    >
      {revisions.map((r, i) => (
        <Fragment key={r.rev}>
          {i > 0 && (
            <li
              aria-hidden="true"
              className={cx('ui-ribbon-link', !vertical && 'mx-2')}
              style={{ '--ui-delay': `${(i - 1) * 240}ms` } as CSSProperties}
            />
          )}
          <Node r={r} vertical={vertical} />
        </Fragment>
      ))}
    </ol>
  );
}
