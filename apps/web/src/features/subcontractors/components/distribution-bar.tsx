import type { SubcontractorKpis } from '@innovo/contracts';
import { statusColor, type StatusCode } from '@innovo/ui';
import { formatCount } from '@/shared/project';
import { subcontractorsMessages } from '../messages';

const text = subcontractorsMessages.table.distribution;

interface Segment {
  id: string;
  label: string;
  count: number;
  colour: StatusCode;
}

/** The buckets the API counts per subcontractor; the rest of the bar (not submitted, E, TR) stays as the track. */
function segmentsOf(s: SubcontractorKpis): Segment[] {
  return [
    { id: 'approved', label: text.approved, count: s.approved, colour: 'A' },
    { id: 'reviseOrRejected', label: text.reviseOrRejected, count: s.reviseOrRejected, colour: 'C' },
    { id: 'underReview', label: text.underReview, count: s.underReview, colour: 'UR' },
  ];
}

/** "Approved 3 · Revise / rejected 2 · Under review 1 · of 10": the counts the API returned. */
export function distributionLabel(s: SubcontractorKpis): string {
  const parts = segmentsOf(s).map((seg) => `${seg.label} ${formatCount(seg.count)}`);
  return `${parts.join(' · ')} · ${text.of(formatCount(s.total))}`;
}

/**
 * The 160 px distribution bar of the league table (docs/design/v2-direction.md 14.3): 8 px tall, 2 px gaps, no letters.
 * Widths are only geometry of the API's counts over its total; the counts themselves are in the tooltip and the columns.
 */
export function DistributionBar({ row }: { row: SubcontractorKpis }) {
  const label = distributionLabel(row);
  const segments = segmentsOf(row).filter((seg) => seg.count > 0);
  return (
    <span role="img" aria-label={label} title={label} className="flex h-2 w-40 max-w-full gap-0.5 overflow-hidden rounded-full bg-fg/10">
      {row.total > 0 &&
        segments.map((seg) => (
          <span
            key={seg.id}
            data-segment={seg.id}
            className="block h-full shrink-0 first:rounded-s-full"
            style={{ inlineSize: `${(seg.count / row.total) * 100}%`, background: statusColor[seg.colour].mark }}
          />
        ))}
    </span>
  );
}
