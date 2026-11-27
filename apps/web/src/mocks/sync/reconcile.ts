import type { RowWarning } from '@innovo/contracts';
import { reconcileCorrections, type Correction } from '@innovo/domain';
import type { ImportedRecord } from '@innovo/importer';
import { toDomainCorrection, type StoredCorrection } from '../stored';

export const SYSTEM_USER = { id: 'system', name: 'Sync' } as const;

type ConflictWarning = Omit<RowWarning, 'id' | 'syncRunId' | 'fileId' | 'logType'>;

export interface ReconcileOutcome {
  readonly corrections: StoredCorrection[];
  readonly resolved: number;
  readonly conflicts: number;
  /** One CORRECTION_CONFLICT warning per new conflict (informational; the actionable object is the correction). */
  readonly conflictWarnings: ConflictWarning[];
  /** Row keys that got a conflict, so their rows can carry the warning code. */
  readonly conflictKeys: Set<string>;
}

function merged(stored: StoredCorrection, next: Correction, nowIso: string): StoredCorrection {
  const closes = next.status === 'RESOLVED';
  return {
    ...stored,
    status: next.status,
    excelValue: next.excelValue,
    conflictExcelValue: next.conflictExcelValue,
    resolution: next.resolution,
    resolvedAt: closes ? nowIso : stored.resolvedAt,
    resolvedBy: closes ? SYSTEM_USER : stored.resolvedBy,
  };
}

function conflictWarning(
  stored: StoredCorrection,
  next: Correction,
  record: ImportedRecord | null,
): ConflictWarning {
  return {
    row: Math.max(1, record?.data.sourceRow ?? 1),
    code: 'CORRECTION_CONFLICT',
    field: stored.field,
    message: `Excel changed ${stored.field} of ${stored.submittalRef} Rev ${stored.rev}, which has a Technical Manager correction.`,
    details: {
      recordKey: stored.rowKey,
      field: stored.field,
      excelOld: stored.excelValue,
      excelNew: next.conflictExcelValue,
      correctionValue: stored.correctedValue,
    },
  };
}

/**
 * Reconciles the corrections with the rows of a newly applied file (ADR-0012; the rule lives in @innovo/domain):
 * Excel equals the correction -> resolved; Excel unchanged -> stays; Excel changed to another value -> conflict,
 * the correction stays in effect. `excel` maps a row key to its new Excel record; a missing key = removed from the file.
 */
export function reconcileAll(
  corrections: readonly StoredCorrection[],
  excel: ReadonlyMap<string, ImportedRecord>,
  nowIso: string,
): ReconcileOutcome {
  const outcome: ReconcileOutcome = {
    corrections: [],
    resolved: 0,
    conflicts: 0,
    conflictWarnings: [],
    conflictKeys: new Set(),
  };
  const groups = new Map<string, StoredCorrection[]>();
  for (const c of corrections) groups.set(c.rowKey, [...(groups.get(c.rowKey) ?? []), c]);
  let resolved = 0;
  let conflicts = 0;
  for (const [rowKey, group] of groups) {
    const record = excel.get(rowKey) ?? null;
    const result = reconcileCorrections(group.map(toDomainCorrection), record?.data ?? null);
    group.forEach((stored, i) => {
      const next = result.corrections[i];
      const moved = result.transitions.some((t) => t.correctionId === stored.id);
      if (next === undefined || !moved) return outcome.corrections.push(stored);
      if (next.status === 'RESOLVED') resolved += 1;
      if (next.status === 'CONFLICT') {
        conflicts += 1;
        outcome.conflictKeys.add(rowKey);
        outcome.conflictWarnings.push(conflictWarning(stored, next, record));
      }
      outcome.corrections.push(merged(stored, next, nowIso));
    });
  }
  return { ...outcome, resolved, conflicts };
}
