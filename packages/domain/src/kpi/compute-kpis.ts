import type { IsoDate } from '../dates';
import type { EvaluatedRow } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import type { SubmittalRowData } from '../submittal';
import { summaryDigestOf } from './digest-build';
import { kpiSummaryOf } from './digest-summary';
import { mergeDisplaySettings } from './display-settings';
import { selectRows, type KpiOptions, type ProjectRows } from './select';
import type { KpiSummary } from './types';

/**
 * KPI summary of an evaluated, filtered population (latest rows are picked here). Counted as a digest is, then read as
 * digests are read (ADR-0030): one rule for both paths.
 */
export function summariseKpis(
  population: readonly EvaluatedRow[],
  settings: ProjectSettings,
  targets: readonly number[],
  today: IsoDate,
): KpiSummary {
  return kpiSummaryOf([summaryDigestOf(population)], settings, targets, today);
}

/**
 * Portfolio KPIs (docs/02 §5b): the same rules over the rows of all selected projects, each row with its own project's
 * settings; counts are summed and rates recomputed from the sums (never an average of project rates).
 * Callers pass ACTIVE projects only (pending projects stay out of the portfolio, D7).
 */
export function computePortfolioKpis(projects: readonly ProjectRows[], options: KpiOptions): KpiSummary {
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
