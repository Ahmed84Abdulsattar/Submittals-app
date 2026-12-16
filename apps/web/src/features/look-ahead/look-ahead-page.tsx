'use client';

import { useState } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { SegmentedControl, Tabs } from '@innovo/ui';
import {
  ReportFilterBar,
  filterMessages,
  type FilterField,
  type ReportFilters,
  useFilterOptions,
  useProjectLogTypes,
  useProjectOptions,
  useReportFilters,
} from '@/shared/filters';
import { Refreshing } from '@/shared/navigation';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { LateLinks } from './components/late-links';
import { StepTable } from './components/step-table';
import { useLateCounts, useStep } from './hooks/use-look-ahead';
import type { Step, Weeks } from './lib/look-ahead';
import { lookAheadMessages as text } from './messages';

/** No date range: the weeks are the range. */
const FIELDS: readonly FilterField[] = ['project', 'logType', 'discipline', 'group', 'category', 'subcontractor', 'location2'];

interface ListProps {
  step: Step;
  list: ReturnType<typeof useStep>;
  projects: readonly ProjectSummary[];
  filters: ReportFilters;
  reportDate: string | undefined;
  onPageChange: (page: number) => void;
}

function StepList({ step, list, projects, filters, reportDate, onPageChange }: ListProps) {
  return (
    <ReportBoundary isLoading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
      {list.data && (
        <Refreshing busy={list.isPlaceholderData}>
          <StepTable {...{ step, projects, filters, reportDate, onPageChange }} data={list.data} showProject={filters.projectIds?.length !== 1} />
        </Refreshing>
      )}
    </ReportBoundary>
  );
}

const FIRST: Record<Step, number> = { submit: 1, back: 1 };

interface ListsProps {
  weeks: Weeks;
  projects: readonly ProjectSummary[];
  filters: ReportFilters;
  /** The report date of the KPI answer of the same selection. */
  reportDate: string | undefined;
}

/** Both lists, each on its own page; another filter or window starts them on page 1 again. */
function Lists({ weeks, projects, filters, reportDate }: ListsProps) {
  const scope = `${weeks}|${JSON.stringify(filters)}`;
  const [at, setAt] = useState({ scope, pages: FIRST });
  const pages = at.scope === scope ? at.pages : FIRST;
  const lists = { submit: useStep('submit', weeks, filters, pages.submit), back: useStep('back', weeks, filters, pages.back) };
  const items = (['submit', 'back'] as const).map((step) => ({
    id: step,
    label: text[step].tab,
    count: lists[step].data?.total,
    panel: <StepList {...{ step, projects, filters, reportDate }} list={lists[step]} onPageChange={(page) => setAt({ scope, pages: { ...pages, [step]: page } })} />,
  }));
  return <Tabs label={text.tabs} items={items} />;
}

function WeeksSwitch({ weeks, onChange }: { weeks: Weeks; onChange: (weeks: Weeks) => void }) {
  return (
    <SegmentedControl
      label={text.weeks.label}
      showLabel
      options={[
        { value: '2', label: text.weeks.two },
        { value: '4', label: text.weeks.four },
      ]}
      value={String(weeks)}
      onValueChange={(value) => onChange(value === '4' ? 4 : 2)}
    />
  );
}

/**
 * Look-ahead `/look-ahead` (docs/05 section 16): the submittals of one log planned for submission and due back from the
 * consultant in the next two or four weeks, by week, over every project unless one is chosen.
 */
export function LookAheadPage() {
  const { filters, setFilters, clear } = useReportFilters();
  const [weeks, setWeeks] = useState<Weeks>(2);
  const projects = useProjectOptions(false);
  const projectId = filters.projectIds?.[0] ?? null;
  const logTypes = useProjectLogTypes(projectId, filters.logType, (logType) => setFilters({ logType }));
  const options = useFilterOptions(projectId === null ? projects.projects.map((p) => p.id) : [projectId], filters.logType);
  const late = useLateCounts(filters);
  const pick = (id: string) => setFilters({ projectIds: id === '' ? undefined : [id] });
  return (
    <div className="space-y-6">
      <ScreenHeader title={text.title} projectName={text.subtitle} />
      <ReportFilterBar
        filters={filters}
        options={options}
        onChange={setFilters}
        onClear={clear}
        fields={FIELDS}
        logTypes={logTypes}
        project={{ value: projectId ?? '', options: projects.options, isLoading: projects.isLoading, allLabel: filterMessages.allProjects, onChange: pick }}
        primaryExtra={<WeeksSwitch weeks={weeks} onChange={setWeeks} />}
      />
      {late.data && <LateLinks kpis={late.data} projectId={projectId} filters={filters} />}
      <ReportBoundary isLoading={projects.isLoading} error={projects.error} onRetry={projects.retry}>
        <Lists {...{ weeks, filters }} projects={projects.projects} reportDate={late.data?.reportDate} />
      </ReportBoundary>
    </div>
  );
}
