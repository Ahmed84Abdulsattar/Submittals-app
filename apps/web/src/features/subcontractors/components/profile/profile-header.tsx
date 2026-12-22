import type { LogType, SubcontractorLogs, SubcontractorProfile } from '@innovo/contracts';
import { Breadcrumbs, Figure, TitleBlock, type TitleBlockCell } from '@innovo/ui';
import { logTypeLabel, type ReportFilters } from '@/shared/filters';
import { TrailLink, hereCrumb, navCrumb } from '@/shared/layout';
import { subcontractorsHref } from '@/shared/navigation';
import { profileMessages as text } from '../../messages-profile';

/** The trail "Subcontractors > {name}": the list step opens it on the same log and dates. */
export function ProfileTrail({ filters, name }: { filters: ReportFilters; name: string | undefined }) {
  const list = navCrumb('/subcontractors', subcontractorsHref(filters));
  return <Breadcrumbs items={name === undefined ? [list] : [list, hereCrumb(name)]} linkComponent={TrailLink} />;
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
