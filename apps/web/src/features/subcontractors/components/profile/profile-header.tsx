import Link from 'next/link';
import type { SubcontractorProfile } from '@innovo/contracts';
import { Figure, Icon, TitleBlock, linkClass, type TitleBlockCell } from '@innovo/ui';
import { buildReportParams, type ReportFilters } from '@/shared/filters';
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

function cellsOf(profile: SubcontractorProfile): TitleBlockCell[] {
  const others = profile.aliases.filter((alias) => alias !== profile.name);
  return [
    { label: text.cells.projects, value: <Figure value={profile.projects.length} format="count" /> },
    { label: text.cells.latest, value: <Figure value={profile.totals.total} format="count" /> },
    { label: text.cells.approvalRate, value: <Figure value={profile.totals.approvalRate} format="percent" /> },
    ...(others.length > 0 ? [{ label: text.cells.alsoWritten, value: others.join(' · ') }] : []),
  ];
}

/**
 * The page head (docs/design/v2-direction.md 14.3 title block): the subcontractor's name, then how many projects, their
 * latest submittals and approval rate across them (the API's figures), and the other spellings found in the logs.
 */
export function ProfileHeader({ profile }: { profile: SubcontractorProfile }) {
  return <TitleBlock overline={text.overline} title={profile.name} cells={cellsOf(profile)} />;
}
