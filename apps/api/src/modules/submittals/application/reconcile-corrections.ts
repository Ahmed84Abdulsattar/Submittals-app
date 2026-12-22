import {
  reconcileCorrections,
  type Correction,
  type CorrectionTransition,
  type FieldValue,
  type LogType,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { overridesOf } from '../domain/correction-plan';
import type { RowChange } from '../domain/sync-plan';
import { auditOf } from './correction-audit';
import { AUDIT_TRAIL, type AuditTrail } from '../../../platform/persistence';
import {
  CORRECTION_REPOSITORY,
  ROW_REPOSITORY,
  type AuditEntry,
  type CorrectionRecord,
  type CorrectionRepository,
  type RowOverrides,
  type RowRepository,
} from './ports';

export interface RaisedConflict {
  readonly correctionId: string;
  readonly submittalRowId: string;
  readonly field: string;
  readonly rowKey: string;
  /** Excel row of the record. */
  readonly sourceRow: number;
  /** The Excel value the correction was made against. */
  readonly excelOld: FieldValue;
  /** The Excel value now. */
  readonly excelNew: FieldValue;
  readonly correctionValue: FieldValue;
}

export interface Reconciled {
  /** Corrections that became RESOLVED because Excel now holds the corrected value (or the row was returned). */
  readonly resolved: number;
  /** Corrections that newly went to CONFLICT in this sync. */
  readonly raised: readonly RaisedConflict[];
  /** Corrections in CONFLICT now (the Technical Manager's review list for this log type). */
  readonly inConflict: number;
}

const ACTION: Readonly<Record<string, string>> = {
  RESOLVED: 'correction.auto-resolved',
  CONFLICT: 'correction.conflict',
  ACTIVE: 'correction.conflict-cleared',
};

function raisedConflict(
  row: { id: string; rowKey: string },
  sourceRow: number | null,
  before: Correction,
  after: Correction,
): RaisedConflict {
  return {
    correctionId: after.id,
    submittalRowId: row.id,
    field: after.field,
    rowKey: row.rowKey,
    sourceRow: sourceRow ?? 1,
    excelOld: before.excelValue,
    excelNew: after.conflictExcelValue,
    correctionValue: after.correctedValue,
  };
}

function groupByRowKey(records: readonly CorrectionRecord[]): Map<string, CorrectionRecord[]> {
  const groups = new Map<string, CorrectionRecord[]>();
  for (const r of records) {
    const key = r.correction.rowKey;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return groups;
}

/**
 * Reconciles the corrections of the rows a sync changed with their new Excel values (ADR-0012, rules in
 * `reconcileCorrections` of @innovo/domain), inside the sync's transaction: Excel equals the corrected value -> RESOLVED
 * (AUTO_MATCHED); unchanged -> stays; changed to another value -> CONFLICT (still effective). A removed row keeps its
 * corrections untouched. The rows' `overrides` copy follows every status change.
 */
@Injectable()
export class CorrectionReconciler {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
  ) {}

  async reconcile(
    projectId: string,
    logType: LogType,
    changed: readonly RowChange[],
    now: Date,
  ): Promise<Reconciled> {
    const records = await this.corrections.inEffect(
      projectId,
      changed.map((c) => c.row.rowKey),
    );
    const byKey = groupByRowKey(records);
    const entries: AuditEntry[] = [];
    const overrides: RowOverrides[] = [];
    const raised: RaisedConflict[] = [];
    let resolved = 0;
    for (const { row, record } of changed) {
      const own = byKey.get(row.rowKey) ?? [];
      const outcome = reconcileCorrections(
        own.map((r) => r.correction),
        record.data,
      );
      for (const t of outcome.transitions) {
        const after = outcome.corrections.find((c) => c.id === t.correctionId);
        const before = own.find((r) => r.correction.id === t.correctionId)?.correction;
        if (after === undefined || before === undefined) continue;
        await this.persist(after, t, now);
        if (t.to === 'RESOLVED') resolved += 1;
        if (t.to === 'CONFLICT') raised.push(raisedConflict(row, record.data.sourceRow, before, after));
        entries.push(auditOf(ACTION[t.to] ?? 'correction.reconciled', projectId, null, { before, after, reason: null }));
      }
      // The row's corrections in effect after the sync are known here: every one it had, with its new status.
      if (outcome.transitions.length > 0) overrides.push({ rowId: row.id, overrides: overridesOf(outcome.corrections) });
    }
    await this.rows.setOverridesMany(overrides);
    await this.audit.append(entries);
    const { total } = await this.corrections.list([projectId], { status: ['CONFLICT'], logType }, { skip: 0, take: 1 });
    return { resolved, raised, inConflict: total };
  }

  private persist(after: Correction, transition: CorrectionTransition, now: Date): Promise<void> {
    return this.corrections.save({
      correction: after,
      resolutionReason: null,
      resolvedById: null,
      resolvedAt: transition.to === 'RESOLVED' ? now.toISOString() : null,
    });
  }
}
