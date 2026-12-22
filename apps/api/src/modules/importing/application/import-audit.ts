import type { AuditRecord } from '../../../platform/persistence';
import type { AuditEntry } from './ports';

/**
 * The shared `audit_log` record of an importing entry (written through AUDIT_TRAIL, in the decision's transaction): a
 * deleted file is a `source_file` entry, every other decision a `sync_run` entry; the detail is kept as `after`.
 */
export function importAuditRecord(entry: AuditEntry): AuditRecord {
  return {
    action: entry.action,
    entityType: entry.action === 'source-file.deleted' ? 'source_file' : 'sync_run',
    entityId: entry.runId,
    projectId: entry.projectId,
    actorId: entry.actorId,
    after: { ...entry.detail },
  };
}
