import { REVISION_STATES, STATUSES, type RevisionState, type Status } from '../codes';
import type { IsoDate } from '../dates';
import { evaluateRows } from '../evaluate/evaluate-rows';
import { matchesFilter } from '../evaluate/filter';
import type { EvaluatedRow, KpiFilter } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import { ratio } from '../ratio';
import { listKey } from '../rules/classification';
import type { SubmittalRowData } from '../submittal';
import { byCategory, byDiscipline, byGroup, byLocation2, bySubcontractor } from './breakdowns';
import { mergeDisplaySettings } from './display-settings';
import { isCounted, rejectionOf, tallyOf, tilesOf, type Tally } from './tally';
import type { KpiSummary, StatusByGroupRow, StatusShare } from './types';

/** The rows of one project (effective values: corrections applied) with that project's settings. */
export interface ProjectRows {
  readonly rows: readonly SubmittalRowData[];
  readonly settings: ProjectSettings;
}

export interface KpiOptions {
  /** Report date. */
  readonly today: IsoDate;
  readonly filter?: KpiFilter;
}

/**
 * D52: one KPI answer runs several rules over the same rows (summary, subcontractors, progress, per project). The
 * evaluation is remembered per rows array, settings object and report date, and forgotten with the rows (WeakMap): the
 * rows are immutable inputs and nobody mutates the evaluated rows (callers only filter, map and copy them).
 */
const evaluated = new WeakMap<
  readonly SubmittalRowData[],
  WeakMap<ProjectSettings, Map<IsoDate, readonly EvaluatedRow[]>>
>();

function evaluatedRowsOf(project: ProjectRows, today: IsoDate): readonly EvaluatedRow[] {
  let bySettings = evaluated.get(project.rows);
  if (bySettings === undefined) {
    bySettings = new WeakMap();
    evaluated.set(project.rows, bySettings);
  }
  let byDate = bySettings.get(project.settings);
  if (byDate === undefined) {
    byDate = new Map();
    bySettings.set(project.settings, byDate);
  }
  let rows = byDate.get(today);
  if (rows === undefined) {
    rows = evaluateRows(project.rows, project.settings, today);
    byDate.set(today, rows);
  }
  return rows;
}

/**
 * Evaluates each project with its own settings (review days, Lists), then applies the filter. Retired legacy rows are
 * left out. `withDates: false` ignores the date range (monthly progress has its own 12-month window).
 */
export function selectRows(
  projects: readonly ProjectRows[],
  options: KpiOptions,
  withDates = true,
): EvaluatedRow[] {
  const filter = options.filter ?? {};
  return projects.flatMap((p) =>
    evaluatedRowsOf(p, options.today).filter((e) => !e.row.retired && matchesFilter(e, filter, withDates)),
  );
}

function sharesOf(t: Tally, settings: ProjectSettings, statuses: readonly Status[]): StatusShare[] {
  return statuses.map((status) => {
    const count = t.statuses[status] ?? 0;
    const description = settings.statusCodes.find((s) => s.code === status)?.description ?? status;
    return { status, description, count, rate: ratio(count, t.total) };
  });
}

function statusByGroup(
  counted: readonly EvaluatedRow[],
  settings: ProjectSettings,
): StatusByGroupRow[] {
  const order = settings.statusCodes.map((s) => s.code);
  return byGroup(counted, settings)
    .filter((bar) => bar.total > 0)
    .map((bar) => {
      const rows = counted.filter((e) => listKey(e.classification.group) === bar.key);
      return {
        group: bar.label,
        groupCode: rows[0]?.classification.groupCode ?? null,
        total: bar.total,
        statuses: sharesOf(tallyOf(rows), settings, order),
      };
    });
}

function countStates(rows: readonly EvaluatedRow[]): Record<RevisionState, number> {
  const states = Object.fromEntries(REVISION_STATES.map((s) => [s, 0])) as Record<
    RevisionState,
    number
  >;
  for (const e of rows) states[e.revisionState] += 1;
  return states;
}

/** KPI summary of an evaluated, filtered population (latest rows are picked here). */
export function summariseKpis(
  population: readonly EvaluatedRow[],
  settings: ProjectSettings,
  targets: readonly number[],
  today: IsoDate,
): KpiSummary {
  const counted = population.filter(isCounted);
  const t = tallyOf(counted);
  const tiles = tilesOf(t);
  return {
    reportDate: today,
    tiles,
    bases: {
      total: t.total,
      withConsultant: t.withConsultant,
      notSubmitted: t.categories.NOT_SUBMITTED,
    },
    approvalRate: tiles.approved.rate,
    rejection: rejectionOf(t, targets),
    statusDistribution: sharesOf(
      t,
      settings,
      settings.statusCodes.filter((s) => s.inDistribution).map((s) => s.code),
    ),
    statusCounts: Object.fromEntries(STATUSES.map((s) => [s, t.statuses[s] ?? 0])) as Record<
      Status,
      number
    >,
    revisionStates: countStates(population),
    byDiscipline: byDiscipline(counted, settings),
    byGroup: byGroup(counted, settings),
    byCategory: byCategory(counted, settings),
    bySubcontractor: bySubcontractor(counted),
    byLocation2: byLocation2(counted, settings),
    statusByGroup: statusByGroup(counted, settings),
    clearCopyReminders: t.clearCopyReminders,
  };
}

/**
 * Portfolio KPIs (docs/02 §5b): the same rules over the rows of all selected projects, each row with its own project's
 * settings; counts are summed and rates recomputed from the sums (never an average of project rates).
 * Callers pass ACTIVE projects only (pending projects stay out of the portfolio, D7).
 */
export function computePortfolioKpis(
  projects: readonly ProjectRows[],
  options: KpiOptions,
): KpiSummary {
  const settings = mergeDisplaySettings(projects.map((p) => p.settings));
  const targets = projects.map((p) => p.settings.rejectionTarget);
  return summariseKpis(selectRows(projects, options), settings, targets, options.today);
}

/** KPIs of one project (docs/05 §5): latest rows only, filters applied (incl. the D5 date range). */
export function computeKpis(
  rows: readonly SubmittalRowData[],
  settings: ProjectSettings,
  options: KpiOptions,
): KpiSummary {
  return computePortfolioKpis([{ rows, settings }], options);
}
