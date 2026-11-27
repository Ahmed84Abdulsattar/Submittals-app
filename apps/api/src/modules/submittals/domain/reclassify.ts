import type { LogType } from '@innovo/domain';
import type { RowView } from './row-model';

/** The row warnings the classification raises (classificationOf); a reclassify replaces exactly these. */
const CLASSIFICATION_WARNINGS: ReadonlySet<string> = new Set([
  'UNKNOWN_CATEGORY',
  'UNKNOWN_MATERIAL_ITEM',
  'UNKNOWN_DISCIPLINE',
]);

/** What a reclassify writes on one row: the computed discipline and the row's warning codes. */
export interface Reclassification {
  readonly id: string;
  readonly discipline: string;
  readonly warnings: readonly string[];
}

/** The stored warnings with the classification ones replaced by the fresh ones; other codes and their order stay. */
export function reclassifiedWarnings(stored: readonly string[], fresh: readonly string[]): string[] {
  const kept = stored.filter((code) => !CLASSIFICATION_WARNINGS.has(code));
  const added = fresh.filter((code) => CLASSIFICATION_WARNINGS.has(code) && !kept.includes(code));
  return [...kept, ...new Set(added)];
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * D48 backfill (ADR-0017 A7): the rows whose stored discipline or classification warnings differ from what the rules
 * give now. Inputs are never touched; only the computed discipline and the warning codes change.
 */
export function reclassificationsOf(views: readonly RowView[]): Reclassification[] {
  return views.flatMap((view) => {
    const discipline = view.ev.classification.discipline;
    const stored = view.stored.warnings;
    const warnings = reclassifiedWarnings(stored, view.ev.warnings.map((w) => w.code));
    const same = view.stored.readModel.discipline === discipline && sameList(stored, warnings);
    return same ? [] : [{ id: view.stored.id, discipline, warnings }];
  });
}

/** One stored discipline value of a log, as counted in the database. */
export interface DisciplineInUse {
  readonly projectId: string;
  readonly logType: LogType;
  readonly discipline: string | null;
}

/** Logs (project + log type) that still store a discipline outside the project's canonical codes (old code, "?"). */
export function logsToReclassify(
  inUse: readonly DisciplineInUse[],
  canonicalCodes: (projectId: string) => ReadonlySet<string> | undefined,
): { projectId: string; logType: LogType }[] {
  const seen = new Map<string, { projectId: string; logType: LogType }>();
  for (const { projectId, logType, discipline } of inUse) {
    const codes = canonicalCodes(projectId);
    if (codes === undefined || codes.size === 0) continue;
    if (discipline !== null && codes.has(discipline)) continue;
    seen.set(`${projectId}|${logType}`, { projectId, logType });
  }
  return [...seen.values()];
}
