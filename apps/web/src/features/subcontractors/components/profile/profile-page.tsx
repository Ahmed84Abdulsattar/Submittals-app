'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import type { PortfolioSubmittalQuery, SubcontractorProfile } from '@innovo/contracts';
import { Card, EmptyState, Reveal } from '@innovo/ui';
import { ReportFilterBar, useProjectLogTypes, useReportFilters, type ReportFilters } from '@/shared/filters';
import { KpiLedger, LedgerSkeleton, MonthlyProgressChart, ledgerOf } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { ReportBoundary } from '@/shared/project';
import { isNotFound, profileQuery, useScopeKpis, useSubcontractorProfile } from '../../hooks/use-subcontractor-profile';
import { useProfileFocus } from '../../hooks/use-profile-focus';
import { figureHref } from '../../lib/register-link';
import { profileMessages as text } from '../../messages-profile';
import { BackLink, ProfileHeader } from './profile-header';
import { ProjectTable } from './project-table';

/** Their records on the page's scope: the route fills it with the register's cross-project table (no feature import). */
export type RecordsSlot = (query: PortfolioSubmittalQuery, caption: string) => ReactNode;

export interface SubcontractorProfilePageProps {
  subcontractorKey: string;
  renderRecords?: RecordsSlot;
}

interface BodyProps {
  profile: SubcontractorProfile;
  filters: ReportFilters;
  focus: string | null;
  setFocus: (projectId: string | null) => void;
  renderRecords?: RecordsSlot;
}

/** The ledger of the scope: across every project, or their figures on the chosen one (which can open the register). */
function ScopeLedger({ profile, filters, focus }: Pick<BodyProps, 'profile' | 'filters' | 'focus'>) {
  const router = useRouter();
  const kpis = useScopeKpis(profile.key, filters, focus);
  if (!kpis.data) return <LedgerSkeleton />;
  const scoped = { ...profileQuery(filters), subcontractor: [profile.name] };
  // D55: the previous scope's figures stay, dimmed and busy, while the chosen project's load.
  const busy = kpis.isPlaceholderData;
  return (
    <Refreshing busy={busy}>
      <KpiLedger
        ledger={ledgerOf(kpis.data)}
        onOpen={focus === null || busy ? undefined : (target) => router.push(figureHref(focus, scoped, target))}
      />
    </Refreshing>
  );
}

function ProfileBody({ profile, filters, focus, setFocus, renderRecords }: BodyProps) {
  const project = profile.projects.find((p) => p.projectId === focus);
  const scope = project ? text.scope.onProject(project.name) : text.scope.allProjects;
  const progress = profile.progressByProject.find((p) => p.projectId === focus)?.monthlyProgress ?? profile.monthlyProgress;
  const records: PortfolioSubmittalQuery = {
    ...profileQuery(filters),
    subcontractor: [profile.key],
    ...(project ? { projectIds: [project.projectId] } : {}),
  };
  return (
    <>
      <ScopeLedger profile={profile} filters={filters} focus={project ? focus : null} />
      <Reveal index={1}>
        <section aria-label={text.projects.title} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-fg">{text.projects.title}</h2>
          <p className="text-caption text-fg-muted">{text.projects.selectHint}</p>
          <ProjectTable projects={profile.projects} focus={project ? focus : null} onFocus={setFocus} />
        </section>
      </Reveal>
      <Reveal index={2}>
        <MonthlyProgressChart progress={progress} title={text.progress.title(scope)} description={text.progress.description} />
      </Reveal>
      {renderRecords && <Reveal index={3}>{renderRecords(records, text.records.caption(scope))}</Reveal>}
    </>
  );
}

function NotFound() {
  return (
    <Card>
      <EmptyState title={text.notFound.title} description={text.notFound.description} />
    </Card>
  );
}

/**
 * A subcontractor's page `/subcontractors/[key]` (D42): their name and figures across every project, the log switch,
 * the KPI ledger of the scope, their figures per project side by side (a row focuses the page on that project), their
 * monthly progress, and their records. Everything is one log; the API computes every figure.
 */
export function SubcontractorProfilePage({ subcontractorKey, renderRecords }: SubcontractorProfilePageProps) {
  const { filters, setFilters, clear } = useReportFilters();
  const { focus, setFocus } = useProfileFocus();
  const logTypes = useProjectLogTypes(focus, filters.logType, (logType) => setFilters({ logType }));
  const profile = useSubcontractorProfile(subcontractorKey, filters);
  const missing = isNotFound(profile.error);
  const projectOptions = (profile.data?.projects ?? []).map((p) => ({ value: p.projectId, label: text.projectLabel(p.code, p.name) }));
  return (
    <div className="space-y-6">
      <BackLink filters={filters} />
      {profile.data && !missing && <ProfileHeader profile={profile.data} />}
      <ReportFilterBar
        filters={filters}
        options={undefined}
        onChange={setFilters}
        onClear={clear}
        fields={['project', 'logType', 'dateRange']}
        logTypes={logTypes}
        project={{ value: focus ?? '', options: projectOptions, allLabel: text.scope.allProjects, isLoading: profile.isPending, onChange: (id) => setFocus(id === '' ? null : id) }}
      />
      {missing ? (
        <NotFound />
      ) : (
        <ReportBoundary isLoading={profile.isPending} error={profile.error} onRetry={() => void profile.refetch()}>
          {profile.data && (
            <ProfileBody profile={profile.data} filters={filters} focus={focus} setFocus={setFocus} renderRecords={renderRecords} />
          )}
        </ReportBoundary>
      )}
    </div>
  );
}
