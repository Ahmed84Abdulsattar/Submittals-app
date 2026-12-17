import type { LogType, RowWarning, SyncCounts } from '@innovo/contracts';
import { countLatest, type RowWarning as DomainWarning } from '@innovo/domain';
import type { ImportedRecord } from '@innovo/importer';
import { rowData, type StoredCorrection, type StoredRow } from '../stored';
import { oldFormatIn } from './old-format';
import type { ParsedFile } from './parsed-file';
import type { SyncPlan } from './plan-file';
import { reconcileAll, type ReconcileOutcome } from './reconcile';

/** Who and when: the ids and the clock of one apply (injected, so tests are deterministic). */
export interface ApplyEnv {
  readonly projectId: string;
  readonly fileId: string;
  readonly runId: string;
  readonly nowIso: string;
  readonly newId: () => string;
}

export interface ApplyInput {
  readonly env: ApplyEnv;
  readonly parsed: ParsedFile;
  readonly plan: SyncPlan;
  /** Every stored row of the project (all log types, all files). */
  readonly rows: readonly StoredRow[];
  readonly corrections: readonly StoredCorrection[];
  /** True when the run carries a confirmed LEGACY_SWITCH hold: the legacy rows of this log are retired. */
  readonly retireLegacy: boolean;
}

export interface ApplyResult {
  readonly rows: StoredRow[];
  readonly corrections: StoredCorrection[];
  readonly warnings: RowWarning[];
  readonly counts: SyncCounts;
}

function storedFrom(
  record: ImportedRecord & { readonly missingFields?: readonly string[] },
  env: ApplyEnv,
  sheet: string,
  existing: StoredRow | null,
  conflict: boolean,
): StoredRow {
  const codes = record.warnings.map((w) => w.code);
  return {
    id: existing?.id ?? env.newId(),
    projectId: env.projectId,
    rowKey: record.rowKey,
    fileId: env.fileId,
    data: rowData(record.data),
    warnings: conflict ? [...codes, 'CORRECTION_CONFLICT'] : codes,
    sheet,
    createdAt: existing?.createdAt ?? env.nowIso,
    updatedAt: env.nowIso,
    removedAt: null,
    retiredAt: existing?.retiredAt ?? null,
    ...(record.missingFields === undefined ? {} : { missingFields: [...record.missingFields] }),
  };
}

const rowWarning = (w: DomainWarning, env: ApplyEnv, logType: LogType, n: number): RowWarning => ({
  id: `${env.runId}-w${n}`,
  syncRunId: env.runId,
  fileId: env.fileId,
  logType,
  row: Math.max(1, w.row ?? 1),
  code: w.code,
  field: w.field,
  message: w.message,
  details: null,
});

function retire(row: StoredRow, nowIso: string): StoredRow {
  return { ...row, data: { ...row.data, retired: true }, retiredAt: nowIso, updatedAt: nowIso };
}

function countsOf(
  input: ApplyInput,
  warnings: number,
  resolved: number,
  conflicts: number,
): SyncCounts {
  const { parsed, plan } = input;
  const old = parsed.source === 'UNIFIED' ? oldFormatIn(input.rows, parsed.logType) : null;
  const byReason: SyncCounts['skippedByReason'] = {};
  for (const s of parsed.skipped) byReason[s.reason] = (byReason[s.reason] ?? 0) + 1;
  return {
    rows: parsed.records.length + parsed.skipped.length,
    new: plan.added.length,
    changed: plan.changed.length,
    unchanged: plan.unchanged.length,
    removed: plan.removed.length,
    warnings,
    skipped: parsed.skipped.length,
    correctionsResolved: resolved,
    correctionsInConflict: conflicts,
    mepExcluded: parsed.mepExcluded,
    normalisedStatuses: parsed.normalisedStatuses,
    skippedByReason: byReason,
    submittals: countLatest(parsed.records.map((r) => r.data)),
    ...(old === null || old.rows === 0 ? {} : { oldFormatSubmittals: old.submittals }),
  };
}

/** Counts of a plan that is reported but not applied (dry run, held run). Corrections are not reconciled. */
export function previewCounts(input: ApplyInput): SyncCounts {
  return countsOf(input, input.parsed.warnings.length, 0, 0);
}

function mergeRows(input: ApplyInput, conflictKeys: ReadonlySet<string>): StoredRow[] {
  const { env, parsed, plan, rows } = input;
  const replacement = new Map<string, StoredRow>();
  for (const { record, existing } of plan.changed) {
    replacement.set(
      existing.id,
      storedFrom(record, env, parsed.sheet, existing, conflictKeys.has(record.rowKey)),
    );
  }
  for (const { existing } of plan.unchanged)
    replacement.set(existing.id, { ...existing, fileId: env.fileId });
  const removed = new Set(plan.removed.map((r) => r.id));
  const retires = (r: StoredRow) =>
    input.retireLegacy &&
    r.data.source === 'LEGACY' &&
    !r.data.retired &&
    r.data.logType === parsed.logType;
  const next = rows.map((r) => {
    if (removed.has(r.id)) return { ...r, removedAt: env.nowIso, updatedAt: env.nowIso };
    return replacement.get(r.id) ?? (retires(r) ? retire(r, env.nowIso) : r);
  });
  return [
    ...next,
    ...plan.added.map((record) => storedFrom(record, env, parsed.sheet, null, false)),
  ];
}

/** The row warnings the importer found, as stored records of a run. */
export function parseWarnings(parsed: ParsedFile, env: ApplyEnv): RowWarning[] {
  return parsed.warnings.map((w, i) => rowWarning(w, env, parsed.logType, i));
}

function warningsOf(
  input: ApplyInput,
  conflicts: ReconcileOutcome['conflictWarnings'],
): RowWarning[] {
  const { env, parsed } = input;
  return [
    ...parseWarnings(parsed, env),
    ...conflicts.map((w, i) => ({
      ...w,
      id: `${env.runId}-c${i}`,
      syncRunId: env.runId,
      fileId: env.fileId,
      logType: parsed.logType,
    })),
  ];
}

/**
 * Applies a plan to the stored rows and corrections, without touching storage: upsert on the row key, soft-remove what
 * left the file, retire legacy rows on a confirmed switch, reconcile corrections (rule in @innovo/domain).
 */
export function applyPlan(input: ApplyInput): ApplyResult {
  const excel = new Map(input.parsed.records.map((r) => [r.rowKey, r]));
  const outcome = reconcileAll(input.corrections, excel, input.env.nowIso);
  const warnings = warningsOf(input, outcome.conflictWarnings);
  return {
    rows: mergeRows(input, outcome.conflictKeys),
    corrections: outcome.corrections,
    warnings,
    counts: countsOf(input, warnings.length, outcome.resolved, outcome.conflicts),
  };
}
