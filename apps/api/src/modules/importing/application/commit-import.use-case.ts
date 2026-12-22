import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CommitImport as CommitImportBody } from '@innovo/contracts';
import { isPlaceholderProjectCode, type LogType } from '@innovo/domain';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, type AuditTrail } from '../../../platform/persistence';
import { importAuditRecord } from './import-audit';
import { SOURCE_FILES, type SourceFilesPort } from '../../integrations/sharepoint';
import {
  ImportFileRejectedError,
  LegacyMappingInvalidError,
  NewProjectNeedsAdminError,
  NotPermittedError,
  PlaceholderProjectCodeError,
  ProjectArchivedError,
  ProjectNameRequiredError,
  ProjectNotFoundError,
  UploadExpiredError,
} from '../domain/errors';
import { causeOf, failureLogLine } from './failure-cause';
import { LegacyUpload, type LegacyUploadInput } from './legacy-upload.use-case';
import { legacyLogTypeOf } from './legacy-checks';
import { soleActiveLegacy } from './legacy-replace';
import {
  FILE_REPOSITORY,
  PENDING_UPLOADS,
  PROJECTS_DIRECTORY,
  PROJECT_VISIBILITY,
  type Actor,
  type FileRepository,
  type PendingUpload,
  type PendingUploads,
  type ProjectRef,
  type ProjectVisibility,
  type ProjectsDirectory,
} from './ports';
import type { SyncOutcome } from './sync-request';
import { SyncFile } from './sync-file.use-case';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

/** The confirmed upload: a legacy file narrows the log type to SD / MS before it is read (D41). */
type CommitInput = Omit<LegacyUploadInput, 'logType'> & { readonly logType: LogType };

interface Target {
  readonly project: ProjectRef;
  readonly created: boolean;
}

/**
 * Step 2 of the one-step import (D30): imports an analysed upload with the log type and project the user confirmed or
 * edited. The uploader's explicit Import is the confirmation, so no hold waits for them (except LEGACY_SWITCH, which retires
 * old rows and stays a decision of an admin with `legacy:switch`). A missing project is created here, ACTIVE for an admin.
 */
@Injectable()
export class CommitImport {
  private readonly logger = new Logger('CommitImport');

  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(PROJECT_VISIBILITY) private readonly visibility: ProjectVisibility,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(PENDING_UPLOADS) private readonly pending: PendingUploads,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(SyncFile) private readonly sync: SyncFile,
    @Inject(LegacyUpload) private readonly legacy: LegacyUpload,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
  ) {}

  async execute(actor: Actor, uploadId: string, body: CommitImportBody): Promise<SyncOutcome> {
    try {
      return await this.commit(actor, uploadId, body);
    } catch (error) {
      // Every refused or failed commit leaves its cause in the log (a rule at warn, a server fault at error).
      const cause = causeOf(error);
      const line = failureLogLine(`Import of upload ${uploadId} as ${body.projectCode} ${body.logType}`, cause);
      if (cause.fault) this.logger.error(line, error instanceof Error ? error.stack : undefined);
      else this.logger.warn(line);
      throw error;
    }
  }

  private async commit(actor: Actor, uploadId: string, body: CommitImportBody): Promise<SyncOutcome> {
    const upload = await this.upload(actor, uploadId);
    const format = upload.format ?? 'UNIFIED';
    if (format === 'LEGACY' && !actor.permissions.has('legacy:import')) throw new NotPermittedError('legacy:import');
    if (format === 'LEGACY') legacyLogTypeOf(body.logType); // no old-format As Built log: refused before a project is created
    if (isPlaceholderProjectCode(body.projectCode)) throw new PlaceholderProjectCodeError(body.projectCode);
    const bytes = await this.sources.download(upload.storageKey);
    if (format === 'UNIFIED') await this.precheck(bytes, body);
    const target = await this.target(actor, body);
    const input: CommitInput = {
      actor,
      projectId: target.project.id,
      fileName: upload.fileName,
      bytes,
      logType: body.logType,
      replacesFileId: body.replacesFileId ?? (await soleActiveLegacy(this.files, target.project.id, body.logType)),
      ownUpload: true,
      createdProject: target.created,
    };
    const outcome = format === 'UNIFIED' ? await this.unified(input) : await this.legacyFile(input, body);
    if (outcome.rejection !== null) this.logger.warn(failureLogLine(`Import of ${upload.fileName} into ${body.projectCode} ${body.logType}`, { ...outcome.rejection, fault: false }));
    if (outcome.rejection === null) {
      // A project still named by its code takes the name the old-format file shows (none in the file: the code stays).
      if (format === 'LEGACY' && !target.created && upload.projectName) await this.projects.nameFromFile(target.project.id, upload.projectName);
      await this.pending.delete(uploadId);
      await this.audit.record(importAuditRecord({ projectId: target.project.id, actorId: actor.userId, action: 'import.committed', runId: outcome.run.id, detail: { fileName: upload.fileName, logType: body.logType, format, createdProject: target.created } }));
    }
    return outcome;
  }

  /** Only the uploader (or an admin) commits an analysed file; anyone else gets the same answer as for an expired one. */
  private async upload(actor: Actor, uploadId: string): Promise<PendingUpload> {
    const found = await this.pending.findById(uploadId, this.clock.now());
    const mine = found !== null && (actor.isAdmin || found.uploadedBy === actor.userId);
    if (found === null || !mine) throw new UploadExpiredError(uploadId);
    return found;
  }

  /** The unified file's own checks with the edited values, before a project is created for it (nothing is left behind). */
  private async precheck(bytes: Uint8Array, body: CommitImportBody): Promise<void> {
    const options = { reportDate: this.clock.today(), expectedProjectCode: body.projectCode, expectedLogType: body.logType };
    const read = await this.reader.read('unified', { bytes, options });
    if (read.rejection !== null) throw new ImportFileRejectedError(read.rejection.code, read.rejection.message);
  }

  private async target(actor: Actor, body: CommitImportBody): Promise<Target> {
    const existing = await this.projects.findByCode(body.projectCode);
    if (existing !== null) {
      if (actor.userId !== null && !(await this.visibility.canSee(actor, existing.id))) throw new ProjectNotFoundError(body.projectCode);
      // Refused before anything is stored: no REJECTED file and no "Sync failed" notice for a project that is archived.
      if (existing.status === 'ARCHIVED') throw new ProjectArchivedError(existing.code);
      return { project: existing, created: false };
    }
    if (!actor.isAdmin) throw new NewProjectNeedsAdminError();
    const name = body.projectName ?? null;
    if (name === null || name.trim() === '') throw new ProjectNameRequiredError();
    return this.projects.ensureFromFile({ code: body.projectCode, name, actor });
  }

  private unified(input: CommitInput): Promise<SyncOutcome> {
    return this.sync.execute({
      actor: input.actor,
      projectId: input.projectId,
      fileName: input.fileName,
      bytes: input.bytes,
      logType: input.logType,
      dryRun: false,
      trigger: 'UPLOAD',
      origin: 'UPLOAD',
      // A manual upload is a deliberate admin action: it always imports, identical bytes included (only a SharePoint
      // sync skips a file it has already read). The same bytes become a new file version that replaces the one in use.
      force: true,
      failIfBusy: false,
      sharepoint: null,
      legacy: null,
      ownUpload: true,
      createdProject: input.createdProject === true,
    });
  }

  private async legacyFile(commit: CommitInput, body: CommitImportBody): Promise<SyncOutcome> {
    const input: LegacyUploadInput = { ...commit, logType: legacyLogTypeOf(commit.logType) };
    if (body.mapping !== undefined) {
      const mapping = this.legacy.checkedMapping({ ...body.mapping, logType: input.logType });
      return this.legacy.importWithMapping(input, mapping);
    }
    const result = await this.legacy.upload(input);
    if (result.kind === 'run') return result.outcome;
    if (result.kind === 'rejected') throw new ImportFileRejectedError(result.rejection.code, result.rejection.message);
    throw new LegacyMappingInvalidError('The columns of this file could not be matched; map them and import again', []);
  }
}
