'use client';

import type { LogType } from '@innovo/contracts';
import { EmptyState } from '@innovo/ui';
import { ReportFilterBar, logTypeLabel, useProjectLogTypes, useReportFilters } from '@/shared/filters';
import { replaceUrl } from '@/shared/navigation';
import { ReportBoundary } from '@/shared/project';
import { useProfileFocus } from '../../hooks/use-profile-focus';
import { isNotFound, useSubcontractorLogs, useSubcontractorProfile } from '../../hooks/use-subcontractor-profile';
import { profileHref } from '../../lib/register-link';
import { profileMessages as text } from '../../messages-profile';
import { MergeThisName } from '../merge/merged-names';
import { LogCards } from './log-cards';
import { ProfileBody, type RecordsSlot } from './profile-body';
import { ProfileHeader, ProfileTrail } from './profile-header';

export type { RecordsSlot } from './profile-body';

export interface SubcontractorProfilePageProps {
  subcontractorKey: string;
  renderRecords?: RecordsSlot;
}

/** Nothing to show: the subcontractor is in another log (the cards above say which), or in none. */
function Missing({ logType, known }: { logType: LogType; known: boolean }) {
  const words = known ? text.notInLog : text.notFound;
  const title = known ? text.notInLog.title(logTypeLabel(logType)) : text.notFound.title;
  return <EmptyState graphic={false} title={title} description={words.description} />;
}

/**
 * A subcontractor's page `/subcontractors/[key]` (D42, docs/05 §15): their name, their three logs side by side, and the log
 * in view in full: figures, performance, what needs attention, projects, disciplines, trend and records. One log at a time
 * and never a total over them (D40); a project's row focuses the page on it. The API computes every figure.
 */
export function SubcontractorProfilePage({ subcontractorKey, renderRecords }: SubcontractorProfilePageProps) {
  const { filters, setFilters, clear } = useReportFilters();
  const { focus, setFocus } = useProfileFocus();
  const logTypes = useProjectLogTypes(focus, filters.logType, (logType) => setFilters({ logType }));
  // The cards count every project: a log the project in focus does not have is shown over all of them.
  const chooseLog = (logType: LogType) =>
    replaceUrl(profileHref(subcontractorKey, { ...filters, logType }, logTypes.includes(logType) ? focus : null));
  const profile = useSubcontractorProfile(subcontractorKey, filters);
  const logs = useSubcontractorLogs(subcontractorKey, filters);
  const missing = isNotFound(profile.error);
  const shown = missing ? undefined : profile.data;
  const named = shown ?? logs.data;
  const projectOptions = (shown?.projects ?? []).map((p) => ({ value: p.projectId, label: text.projectLabel(p.code, p.name) }));
  const valid = shown?.projects.some((p) => p.projectId === focus) ? focus : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ProfileTrail filters={filters} name={named?.name} />
        {named && <MergeThisName subcontractorKey={named.key} />}
      </div>
      {named && <ProfileHeader named={named} logType={filters.logType} profile={shown} />}
      <ReportFilterBar
        filters={filters}
        options={undefined}
        onChange={setFilters}
        onClear={clear}
        fields={['project', 'logType', 'dateRange']}
        logTypes={logTypes}
        project={{ value: focus ?? '', options: projectOptions, allLabel: text.scope.allProjects, isLoading: profile.isPending, onChange: (id) => setFocus(id === '' ? null : id) }}
      />
      {logs.data && <LogCards logs={logs.data.logs} current={filters.logType} onChoose={chooseLog} />}
      {missing && !logs.isPending ? (
        <Missing logType={filters.logType} known={!isNotFound(logs.error)} />
      ) : (
        <ReportBoundary isLoading={profile.isPending || missing} error={missing ? null : profile.error} onRetry={() => void profile.refetch()}>
          {shown && <ProfileBody profile={shown} filters={filters} focus={valid} setFocus={setFocus} renderRecords={renderRecords} />}
        </ReportBoundary>
      )}
    </div>
  );
}
