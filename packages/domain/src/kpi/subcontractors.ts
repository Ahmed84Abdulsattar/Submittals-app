import type { EvaluatedRow } from '../evaluate/types';
import { subcontractorBuckets } from './buckets';
import { digestsOfProjects } from './digest-build';
import { subcontractorDirectoryOfDigests, subcontractorProfileOfDigests } from './digest-subcontractors';
import { subcontractorRowsOf } from './digest-summary';
import { selectRows, type KpiOptions, type ProjectRows } from './select';
import type { IdentifiedProjectRows, SubcontractorDirectoryEntry, SubcontractorProfile } from './subcontractor-types';
import { isCounted } from './tally';
import type { SubcontractorKpis } from './types';

/** Subcontractors table rows (detailed tab, D2) from an evaluated, filtered population: counts + approval rate. */
export function summariseSubcontractors(population: readonly EvaluatedRow[]): SubcontractorKpis[] {
  return subcontractorRowsOf(subcontractorBuckets(population.filter(isCounted)));
}

/**
 * KPIs per subcontractor (docs/05 §10.2): latest rows only, same filters as the dashboard; names grouped by
 * `subcontractorKey` (ADR-0015), blank = "(none)". Largest first.
 */
export function computeSubcontractorKpis(projects: readonly ProjectRows[], options: KpiOptions): SubcontractorKpis[] {
  return summariseSubcontractors(selectRows(projects, options));
}

/** Portfolio list of subcontractors (D42): their KPIs across the selected projects, aliases and project count. */
export function subcontractorDirectory(
  projects: readonly IdentifiedProjectRows[],
  options: KpiOptions,
): SubcontractorDirectoryEntry[] {
  return subcontractorDirectoryOfDigests(digestsOfProjects(projects, options));
}

/**
 * One subcontractor's page (D42) for a name or key: null for "(none)" or when none of their latest rows is in the
 * selection. The caller's own subcontractor filter is replaced by this subcontractor.
 */
export function computeSubcontractorProfile(
  projects: readonly IdentifiedProjectRows[],
  nameOrKey: string,
  options: KpiOptions,
): SubcontractorProfile | null {
  return subcontractorProfileOfDigests(digestsOfProjects(projects, options), nameOrKey, options.today);
}
