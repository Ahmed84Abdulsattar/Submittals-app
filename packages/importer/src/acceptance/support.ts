import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  computeKpis, computeMonthlyProgress, evaluateRows,
  type KpiSummary, type MonthlyProgress, type ProjectSettings, type SubmittalRowData,
} from '@innovo/domain';
import type { UnifiedImportResult } from '../unified/import-unified';
import { projectSettingsFromImport } from '../unified/settings';

/** Test helpers (not exported from the package). */
export function fixtureJson<T>(name: string): T {
  const path = fileURLToPath(new URL(`../../../../docs/data/fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export interface Analysis {
  readonly rows: readonly SubmittalRowData[];
  readonly settings: ProjectSettings;
  readonly kpis: KpiSummary;
  readonly progress: MonthlyProgress;
}

/** Settings, KPIs and monthly progress of an import, computed by the domain for a report date. */
export function analyse(result: UnifiedImportResult, today: string): Analysis {
  const reviewDays = result.project?.reviewDays;
  if (!reviewDays) throw new Error('import was rejected');
  const settings = projectSettingsFromImport(result.lists, reviewDays);
  const rows = result.records.map((r) => r.data);
  return {
    rows,
    settings,
    kpis: computeKpis(rows, settings, { today }),
    progress: computeMonthlyProgress([{ rows, settings }], { today }),
  };
}

export function evaluated(analysis: Analysis, today: string) {
  return evaluateRows(analysis.rows, analysis.settings, today);
}

/** Warning counts keyed by code. */
export function countBy(items: readonly { readonly code: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) out[item.code] = (out[item.code] ?? 0) + 1;
  return out;
}
