import type { Submittal } from '@innovo/contracts';
import { CalculatedMarker, CorrectedBadge, RevisionBadge, SourceTag, Tag } from '@innovo/ui';
import { registerMessages } from '../messages';

const text = registerMessages.markers;

interface RowMarkersProps {
  submittal: Submittal;
  /** Show the latest-revision badge too (the detail panel does; the table only flags S and X). */
  showLatest?: boolean;
  /** Leave the revision state out (the drawer head says it as "Rev 1 · Superseded"). */
  hideRevision?: boolean;
}

/** Revision state, legacy source, retired / removed and corrected-in-app markers of a row. */
export function RowMarkers({ submittal: s, showLatest = false, hideRevision = false }: RowMarkersProps) {
  const corrected = s.corrections.filter((c) => c.status === 'ACTIVE' || c.status === 'CONFLICT').length;
  return (
    <>
      {!hideRevision && (showLatest || s.revisionState !== 'L') && <RevisionBadge state={s.revisionState} />}
      {s.source === 'LEGACY' && <SourceTag />}
      {s.retired && (
        <Tag tone="neutral" icon="lock" description={text.retiredHint}>
          {text.retired}
        </Tag>
      )}
      {s.removedFromSource && (
        <Tag tone="terminated" icon="ban" description={text.removedHint}>
          {text.removed}
        </Tag>
      )}
      {s.correctedInApp && <CorrectedBadge fields={corrected} />}
    </>
  );
}

/**
 * C red when overdue; a 0 steps back in the muted-zero token and a blank dash is muted like every other dash, so the eye
 * lands on the overdue rows (v2-direction 14.2, audit 2026-11-23).
 */
function overdueTone(days: number | null): string {
  if (days === null) return 'text-fg-muted';
  return days > 0 ? 'font-semibold text-rejected' : 'text-fg-zero';
}

/** Overdue Days as in Excel, with the "Calculated" marker when the app calculated it (legacy rows). */
export function OverdueCell({ submittal: s }: { submittal: Submittal }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={overdueTone(s.overdueDays)}>{s.overdueDays ?? '-'}</span>
      {s.overdueSource === 'CALCULATED' && <CalculatedMarker />}
    </span>
  );
}
