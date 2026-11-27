import type { Correction } from '@innovo/domain';
import type { JsonObject } from '../../../platform/events';
import type { AuditEntry } from './ports';

/** The audit snapshot of a correction (who / when are the entry's own columns). */
export const snapshotOf = (c: Correction): JsonObject => ({
  field: c.field,
  status: c.status,
  excelValue: c.excelValue,
  correctedValue: c.correctedValue,
  conflictExcelValue: c.conflictExcelValue,
  resolution: c.resolution,
});

export function auditOf(
  action: string,
  projectId: string,
  actorId: string | null,
  change: { readonly before: Correction | null; readonly after: Correction; readonly reason: string | null },
): AuditEntry {
  return {
    projectId,
    actorId,
    action,
    entityType: 'correction',
    entityId: change.after.id,
    before: change.before === null ? null : snapshotOf(change.before),
    after: snapshotOf(change.after),
    reason: change.reason,
  };
}
