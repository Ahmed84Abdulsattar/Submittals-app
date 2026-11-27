import { DEFAULT_REJECTION_TARGET, type KpiCategory, type ProjectSettings, type Status, type StatusCodeDefinition } from '@innovo/domain';
import { DEFAULT_DISCIPLINES, type Disciplines } from './disciplines';
import type { ReferenceLists } from './lists-types';
import type { ReviewDays } from './types';

/** Unified v1 status table (docs/05 §5): A+B approved, UR under review, C+D revise / rejected, NS not submitted, E+TR other. */
const STATUS_BUCKETS: readonly (readonly [Status, KpiCategory, boolean])[] = [
  ['A', 'APPROVED', true], ['B', 'APPROVED', true], ['C', 'REJECTED', true], ['D', 'REJECTED', false],
  ['E', 'OTHER', false], ['TR', 'OTHER', false], ['UR', 'UNDER_REVIEW', true], ['NS', 'NOT_SUBMITTED', true],
];


function statusCodes(lists: ReferenceLists): StatusCodeDefinition[] {
  return STATUS_BUCKETS.map(([code, category, inDistribution]) => {
    const entry = lists.statuses.find((s) => s.code.toUpperCase() === code);
    return { code, description: entry?.description ?? code, nextAction: entry?.nextAction ?? null, category, inDistribution };
  });
}

/**
 * Project settings from what the importer read: the file's Lists, its review days (I4 / I5) and the default status
 * buckets. Used by tests and by the mock seed; the backend stores the same data per project. Disciplines are the
 * template set's canonical ones with variants (ADR-0017 A3), never the file's own Discipline table.
 */
export function projectSettingsFromImport(
  lists: ReferenceLists,
  reviewDays: ReviewDays,
  rejectionTarget: number = DEFAULT_REJECTION_TARGET,
  disciplines: Disciplines = DEFAULT_DISCIPLINES,
): ProjectSettings {
  return {
    reviewDaysRev0: reviewDays.rev0,
    reviewDaysResubmission: reviewDays.resubmission,
    rejectionTarget,
    statusCodes: statusCodes(lists),
    disciplines,
    categories: lists.categories,
    materialItems: lists.materialItems,
    locations: lists.locations,
  };
}
