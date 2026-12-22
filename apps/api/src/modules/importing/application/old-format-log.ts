import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_TRAIL, type AuditTrail } from '../../../platform/persistence';
import { importAuditRecord } from './import-audit';
import type { LogType } from '@innovo/domain';
import { FILE_REPOSITORY, SYNC_ROWS, type FileRepository, type OldFormatCounts, type RetiredLegacy, type StoredFile, type SyncRows } from './ports';

interface NamedFile {
  readonly id: string;
  readonly fileName: string;
}

/** The old-format log of a project + log: its figures and the file(s) that carry it, newest first. */
export interface OldFormatSet extends OldFormatCounts {
  readonly files: readonly NamedFile[];
}

/** An old-format log that a switch to the current template put aside, and the run that did it. */
export interface PutAsideLog extends OldFormatSet {
  readonly projectId: string;
  readonly logType: LogType;
  readonly set: RetiredLegacy;
}

/**
 * ADR-0011 A4: the old-format data that the first current-template file of a log puts aside, and its way back. When the file
 * in use leaves (undo, delete) and no earlier current-template file exists, exactly the rows the newest switch put aside
 * are used again, as they were, with the file(s) they came from. Runs inside the caller's unit of work.
 */
@Injectable()
export class OldFormatLog {
  constructor(
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
  ) {}

  /** What comes back when `file` leaves with no earlier file to go back to; null when there is no old-format log aside. */
  async behind(file: StoredFile): Promise<PutAsideLog | null> {
    const { projectId, logType } = file;
    if (projectId === null || file.source !== 'UNIFIED') return null;
    const set = await this.rows.lastRetiredLegacy(projectId, logType);
    if (set === null) return null;
    return { projectId, logType, set, rows: set.rows, submittals: set.submittals, files: await this.named(projectId, logType, (f) => set.sourceFileIds.includes(f.id)) };
  }

  /** The old-format log in use now (a current-template file used again puts it aside); null when there is none. */
  async inUse(projectId: string, logType: LogType): Promise<OldFormatSet | null> {
    const live = await this.rows.countLiveLegacy(projectId, logType);
    if (live.rows === 0) return null;
    return { ...live, files: await this.named(projectId, logType, (f) => f.status === 'ACTIVE') };
  }

  /** The rows put aside are live again and their files are in use again; audited on the run that is undone. */
  async bringBack(log: PutAsideLog, actorId: string | null): Promise<void> {
    const { projectId, logType, set } = log;
    const restored = await this.rows.restoreLegacy(projectId, logType, set.syncRunId);
    await this.files.setStatus(log.files.map((f) => f.id), 'ACTIVE');
    await this.audit.record(importAuditRecord({ projectId, actorId, action: 'legacy.restored', runId: set.syncRunId, detail: { logType, legacyRowsRestored: restored, files: log.files.map((f) => f.fileName).join(', ') } }));
  }

  private async named(projectId: string, logType: LogType, wanted: (file: StoredFile) => boolean): Promise<NamedFile[]> {
    const own = (await this.files.ofLog(projectId, logType)).filter((f) => f.source === 'LEGACY' && wanted(f));
    return own.sort((a, b) => b.lastModifiedAt.localeCompare(a.lastModifiedAt)).map((f) => ({ id: f.id, fileName: f.fileName }));
  }
}
