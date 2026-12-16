import Link from 'next/link';
import type { LogType, SubcontractorLogs, SubcontractorProfile } from '@innovo/contracts';
import { Figure, Icon, TitleBlock, linkClass, type TitleBlockCell } from '@innovo/ui';
import { buildReportParams, logTypeLabel, type ReportFilters } from '@/shared/filters';
import { profileMessages as text } from '../../messages-profile';

/** Back to the list, on the same log and dates. */
export function BackLink({ filters }: { filters: ReportFilters }) {
  const qs = buildReportParams(new URLSearchParams(), { logType: filters.logType, from: filters.from, to: filters.to }).toString();
  return (
    // A back link points back only: the action pill's trailing chevron is hidden (it read "< Subcontractors >"), as
    // on File detail.
    <Link href={qs ? `/subcontractors?${qs}` : '/subcontractors'} className={`${linkClass} self-start before:hidden`}>
      <Icon name="chevron-left" size={16} aria-hidden="true" className="ui-nudge-start" />
      {text.back}
    </Link>
  );
}

const otherNames = ({ name, aliases }: Pick<SubcontractorLogs, 'name' | 'aliases'>): TitleBlockCell[] => {
  const others = aliases.filter((alias) => alias !== name);
  return others.length > 0 ? [{ label: text.cells.alsoWritten, value: others.join(' · ') }] : [];
};

function figureCells(profile: SubcontractorProfile): TitleBlockCell[] {
  return [
    { label: text.cells.projects, value: <Figure value={profile.projects.length} format="count" /> },
    { label: text.cells.latest, value: <Figure value={profile.totals.total} format="count" /> },
    { label: text.cells.approvalRate, value: <Figure value={profile.totals.approvalRate} format="percent" /> },
  ];
}

interface ProfileHeaderProps {
  /** Their name and spellings: of the log in view, or of any log when this one has none of their submittals. */
  named: Pick<SubcontractorLogs, 'name' | 'aliases'>;
  logType: LogType;
  /** Their figures in the log in view; undefined when they have no submittal in it. */
  profile: SubcontractorProfile | undefined;
}

/**
 * The page head (docs/design/v2-direction.md 14.3 title block): the subcontractor's name, then the log in view with how
 * many projects, latest submittals and the approval rate in it (the API's figures), and the other spellings found.
 */
export function ProfileHeader({ named, logType, profile }: ProfileHeaderProps) {
  const cells: TitleBlockCell[] = [
    { label: text.cells.log, value: logTypeLabel(logType) },
    ...(profile ? figureCells(profile) : []),
    ...otherNames(named),
  ];
  return <TitleBlock overline={text.overline} title={named.name} cells={cells} />;
}
