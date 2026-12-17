'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import type { BreakdownBar, KpiSummary, PortfolioSubmittalQuery, SubcontractorProfile } from '@innovo/contracts';
import { Reveal } from '@innovo/ui';
import type { ReportFilters } from '@/shared/filters';
import { BreakdownChart, KpiLedger, LedgerSkeleton, MonthlyProgressChart, figureHref, ledgerOf, type TileTarget } from '@/shared/kpi';
import { Refreshing } from '@/shared/navigation';
import { profileQuery, useScopeKpis, useSubcontractorProfile } from '../../hooks/use-subcontractor-profile';
import { profileMessages as text } from '../../messages-profile';
import { AttentionLists } from './attention-lists';
import { PerformancePanel } from './performance-panel';
import { ProjectTable } from './project-table';

/** Their records on the page's scope: the route fills it with the register's cross-project table (no feature import). */
export type RecordsSlot = (query: PortfolioSubmittalQuery, caption: string) => ReactNode;

export interface ProfileBodyProps {
  /** Their figures in the log in view, over every project. */
  profile: SubcontractorProfile;
  filters: ReportFilters;
  /** The project the page looks at, one of `profile.projects`; null for all of them. */
  focus: string | null;
  setFocus: (projectId: string | null) => void;
  renderRecords?: RecordsSlot;
}

const withRows = (bars: readonly BreakdownBar[]): BreakdownBar[] => bars.filter((bar) => bar.total > 0);

/** Disciplines and categories they work in: only those with a submittal of theirs. */
function Breakdowns({ kpis, onOpen }: { kpis: KpiSummary; onOpen: (target: TileTarget) => void }) {
  const t = text.breakdown;
  const disciplines = withRows(kpis.byDiscipline);
  const categories = withRows(kpis.byCategory);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {disciplines.length > 0 && (
        <BreakdownChart
          title={t.disciplineTitle}
          description={t.disciplineDescription}
          category={t.discipline}
          bars={disciplines}
          limit={8}
          onOpen={(discipline) => onOpen({ discipline: [discipline] })}
        />
      )}
      {categories.length > 0 && (
        <BreakdownChart
          title={t.categoryTitle}
          description={t.categoryDescription}
          category={t.category}
          bars={categories}
          limit={8}
          onOpen={(category) => onOpen({ category: [category] })}
        />
      )}
    </div>
  );
}

/**
 * The scope in view (every project, or the chosen one): key figures, how they perform and what needs attention. The
 * figures open the register on what they count.
 */
function ScopeFigures({ profile, filters, focus }: Pick<ProfileBodyProps, 'profile' | 'filters' | 'focus'>) {
  const router = useRouter();
  const kpis = useScopeKpis(profile.key, filters, focus);
  const scoped = useSubcontractorProfile(profile.key, filters, focus);
  const named = { ...profileQuery(filters), subcontractor: [profile.name] };
  const scope = focus === null ? text.scope.allProjects : text.scope.onProject(profile.projects.find((p) => p.projectId === focus)?.name ?? '');
  // D55: the previous scope's figures stay, dimmed and busy, while the chosen project's load.
  const busy = kpis.isPlaceholderData || scoped.isPlaceholderData;
  return (
    <Refreshing busy={busy} className="space-y-6">
      {kpis.data ? (
        <KpiLedger ledger={ledgerOf(kpis.data)} onOpen={busy ? undefined : (target) => router.push(figureHref(focus, named, target))} />
      ) : (
        <LedgerSkeleton />
      )}
      {scoped.data && <PerformancePanel performance={scoped.data.performance} scope={scope} />}
      {scoped.data && (
        <AttentionLists
          tiles={scoped.data.tiles}
          filters={named}
          subcontractorKey={profile.key}
          projectId={focus}
          codeOf={(id) => profile.projects.find((p) => p.projectId === id)?.code}
          savedAt={kpis.data?.fileLastSavedAt ?? null}
        />
      )}
    </Refreshing>
  );
}

/** Where their submittals are: the bars of the same scope, from the KPI answer the key figures already loaded. */
function ScopeBreakdowns({ profile, filters, focus }: Pick<ProfileBodyProps, 'profile' | 'filters' | 'focus'>) {
  const router = useRouter();
  const kpis = useScopeKpis(profile.key, filters, focus);
  if (!kpis.data) return null;
  const named = { ...profileQuery(filters), subcontractor: [profile.name] };
  return (
    <Refreshing busy={kpis.isPlaceholderData}>
      <Breakdowns kpis={kpis.data} onOpen={(target) => router.push(figureHref(focus, named, target))} />
    </Refreshing>
  );
}

/**
 * The page of one log, most important first: key figures, performance, what needs attention, project by project, where
 * their submittals are, the monthly trend and every record.
 */
export function ProfileBody({ profile, filters, focus, setFocus, renderRecords }: ProfileBodyProps) {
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
      <ScopeFigures profile={profile} filters={filters} focus={focus} />
      <Reveal index={1}>
        <section aria-label={text.projects.title} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-fg">{text.projects.title}</h2>
          <p className="text-caption text-fg-muted">{text.projects.selectHint}</p>
          <ProjectTable projects={profile.projects} focus={focus} onFocus={setFocus} />
        </section>
      </Reveal>
      <ScopeBreakdowns profile={profile} filters={filters} focus={focus} />
      <Reveal index={2}>
        <MonthlyProgressChart progress={progress} title={text.progress.title(scope)} description={text.progress.description} />
      </Reveal>
      {renderRecords && <Reveal index={3}>{renderRecords(records, text.records.caption(scope))}</Reveal>}
    </>
  );
}
