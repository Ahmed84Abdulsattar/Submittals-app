import type { IconName } from '../../icons/icon';
import type { StatusTone } from '../../tokens';
import { Tag } from './tag';

export type RevisionState = 'L' | 'S' | 'X';

interface RevisionStyle {
  tone: StatusTone;
  icon: IconName;
  label: string;
  description: string;
}

const revisionStyle: Record<RevisionState, RevisionStyle> = {
  L: {
    tone: 'information',
    icon: 'check',
    label: 'Latest',
    description: 'Latest revision (L): counted in KPIs',
  },
  S: {
    tone: 'neutral',
    icon: 'layers',
    label: 'Superseded',
    description: 'Superseded revision (S): history only',
  },
  X: {
    tone: 'terminated',
    icon: 'ban',
    label: 'Terminated',
    description: 'Terminated revision (X): excluded from KPIs',
  },
};

export interface RevisionBadgeProps {
  /** RevisionState from the register row (L / S / X). */
  state: RevisionState;
  /** Overrides the default English word. */
  label?: string;
  className?: string;
}

/** Revision state of a log row: L latest, S superseded, X terminated. */
export function RevisionBadge({ state, label, className }: RevisionBadgeProps) {
  const s = revisionStyle[state];
  return (
    <Tag tone={s.tone} icon={s.icon} description={s.description} className={className}>
      {`${state} ${label ?? s.label}`}
    </Tag>
  );
}

export interface SourceTagProps {
  /** Overrides "Legacy". */
  label?: string;
  className?: string;
}

/** Row or revision that comes from a legacy log (history only, ADR-0011). */
export function SourceTag({ label = 'Legacy', className }: SourceTagProps) {
  return (
    <Tag
      tone="neutral"
      icon="history"
      description="Imported from a legacy log (history)"
      className={className}
    >
      {label}
    </Tag>
  );
}

export interface CorrectedBadgeProps {
  /** Number of corrected fields on the row, shown when above one. */
  fields?: number;
  label?: string;
  className?: string;
}

/** The Technical Manager corrected a field of this row in the app (ADR-0012). */
export function CorrectedBadge({
  fields,
  label = 'Corrected in app',
  className,
}: CorrectedBadgeProps) {
  const text = fields && fields > 1 ? `${label} (${fields})` : label;
  return (
    <Tag
      tone="information"
      icon="pencil"
      description="A field differs from the Excel file by a recorded correction"
      className={className}
    >
      {text}
    </Tag>
  );
}

export type MonthState =
  { kind: 'live' } | { kind: 'notClosed' } | { kind: 'closed'; version: number };

export interface MonthStateTagProps {
  state: MonthState;
  className?: string;
}

/** The visible text of a MonthStateTag, for a control whose name has to start with what it shows (WCAG 2.5.3). */
export function monthStateLabel(state: MonthState): string {
  if (state.kind === 'live') return 'Live';
  if (state.kind === 'notClosed') return 'Not closed';
  return `Closed v${state.version}`;
}

/** Month-end report state: "Live", "Not closed" or "Closed v3" (a re-close creates a new version). */
export function MonthStateTag({ state, className }: MonthStateTagProps) {
  if (state.kind === 'live') {
    return (
      <Tag
        tone="underReview"
        icon="dot"
        description="Current month, figures update with every sync"
        className={className}
      >
        {monthStateLabel(state)}
      </Tag>
    );
  }
  if (state.kind === 'notClosed') {
    return (
      <Tag
        tone="notSubmitted"
        icon="circle"
        description="Month has ended but no admin has closed it yet"
        className={className}
      >
        {monthStateLabel(state)}
      </Tag>
    );
  }
  return (
    <Tag tone="neutral" icon="lock" description="Frozen snapshot, read-only" className={className}>
      {monthStateLabel(state)}
    </Tag>
  );
}

export interface CalculatedMarkerProps {
  /** Overrides "Calculated". */
  label?: string;
  className?: string;
}

/** Marks a value the app calculated (legacy Overdue Days) instead of reading from the Excel file. */
export function CalculatedMarker({ label = 'Calculated', className }: CalculatedMarkerProps) {
  return (
    <Tag
      tone="notSubmitted"
      icon="calculator"
      description="Calculated by the app, not read from the Excel file"
      className={className}
    >
      {label}
    </Tag>
  );
}
