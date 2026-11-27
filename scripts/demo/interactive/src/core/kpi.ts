/**
 * Every figure of the demo comes from @innovo/domain (the same rules as the app's mock API and the future backend).
 * This file only picks the projects and rows; it never computes a rate itself.
 */
import {
  computeKpis,
  computeMonthlyProgress,
  computePortfolioKpis,
  computeSubcontractorKpis,
  computeSubcontractorProfile,
  endOfMonth,
  evaluateRows,
  subcontractorDirectory,
  type EvaluatedRow,
  type IdentifiedProjectRows,
  type IsoDate,
  type KpiFilter,
  type KpiSummary,
  type LogType,
  type MonthlyProgress,
  type SubcontractorDirectoryEntry,
  type SubcontractorKpis,
  type SubcontractorProfile,
  type SubmittalRowData,
} from '@innovo/domain';
import { REPORT_DATE, type DemoProject, type DemoRow } from './data';
import { store } from './store';

export const TODAY: IsoDate = REPORT_DATE;

/** Projects that count in dashboards and the register: ACTIVE ones (PENDING waits for an admin). */
export function activeProjects(): DemoProject[] {
  return store.data.projects.filter((p) => p.status === 'ACTIVE');
}

export function projectById(id: string): DemoProject | undefined {
  return store.data.projects.find((p) => p.id === id);
}

/** Log types a project has rows for (SD / MS / AB order). */
export function logTypesOf(project: DemoProject): LogType[] {
  const present = new Set(project.rows.map((r) => r.data.logType));
  return (['SD', 'MS', 'AB'] as const).filter((t) => present.has(t));
}

/** Stable row arrays per project: the domain memoises evaluation per array (WeakMap). */
const rowArrays = new WeakMap<readonly DemoRow[], readonly SubmittalRowData[]>();
function rowDataOf(project: DemoProject): readonly SubmittalRowData[] {
  let rows = rowArrays.get(project.rows);
  if (rows === undefined) {
    rows = project.rows.map((r) => r.data);
    rowArrays.set(project.rows, rows);
  }
  return rows;
}

const sourceOf = (p: DemoProject): IdentifiedProjectRows => ({
  rows: rowDataOf(p),
  settings: p.settings,
  projectId: p.id,
});

/** Projects in scope: one id, or every active project when null. */
export function scope(projectId: string | null): DemoProject[] {
  if (projectId === null) return activeProjects();
  const p = projectById(projectId);
  return p === undefined ? [] : [p];
}

export interface KpiQuery {
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly filter?: Omit<KpiFilter, 'logTypes'>;
  readonly today?: IsoDate;
}

const optionsOf = (q: KpiQuery) => ({
  today: q.today ?? TODAY,
  filter: { ...q.filter, logTypes: [q.logType] },
});

/** Dashboard summary (tiles, distribution, breakdowns) of one project or the portfolio. */
export function kpiSummary(q: KpiQuery): KpiSummary {
  return computePortfolioKpis(scope(q.projectId).map(sourceOf), optionsOf(q));
}

/** Tiles of each project on its own (the portfolio's Projects table). */
export function kpisByProject(q: Omit<KpiQuery, 'projectId'>): { project: DemoProject; summary: KpiSummary }[] {
  return activeProjects().map((project) => ({
    project,
    summary: computeKpis(rowDataOf(project), project.settings, optionsOf({ ...q, projectId: project.id })),
  }));
}

/** 12 months ending in the report month (or `month`), every revision (docs/05 §5). */
export function monthlyProgress(q: KpiQuery & { readonly month?: string }): MonthlyProgress {
  const today = q.month === undefined ? (q.today ?? TODAY) : endOfMonth(q.month);
  return computeMonthlyProgress(scope(q.projectId).map(sourceOf), optionsOf({ ...q, today }));
}

export function subcontractorKpis(q: KpiQuery): SubcontractorKpis[] {
  return computeSubcontractorKpis(scope(q.projectId).map(sourceOf), optionsOf(q));
}

export function subcontractors(q: KpiQuery): SubcontractorDirectoryEntry[] {
  return subcontractorDirectory(scope(q.projectId).map(sourceOf), optionsOf(q));
}

export function subcontractorProfile(key: string, q: KpiQuery): SubcontractorProfile | null {
  return computeSubcontractorProfile(scope(q.projectId).map(sourceOf), key, optionsOf(q));
}

/** A register row: the stored row plus every calculated column for the report date. */
export interface RegisterRow {
  readonly project: DemoProject;
  readonly row: DemoRow;
  readonly ev: EvaluatedRow;
}

const evaluatedCache = new WeakMap<readonly DemoRow[], readonly EvaluatedRow[]>();

/** Every row of a project, evaluated with the project's settings (L / S / X, status, due date, overdue...). */
export function registerRows(project: DemoProject): RegisterRow[] {
  let evs = evaluatedCache.get(project.rows);
  if (evs === undefined) {
    evs = evaluateRows(rowDataOf(project), project.settings, TODAY);
    evaluatedCache.set(project.rows, evs);
  }
  const list = evs;
  return project.rows.flatMap((row, i) => {
    const ev = list[i];
    return ev === undefined ? [] : [{ project, row, ev }];
  });
}

/** All revisions of one Ref. in a project (oldest first). */
export function revisionsOf(project: DemoProject, logType: LogType, ref: string): RegisterRow[] {
  const key = ref.trim().toLowerCase();
  return registerRows(project)
    .filter((r) => r.row.data.logType === logType && r.row.data.submittalRef.trim().toLowerCase() === key)
    .sort((a, b) => a.row.data.rev - b.row.data.rev);
}
