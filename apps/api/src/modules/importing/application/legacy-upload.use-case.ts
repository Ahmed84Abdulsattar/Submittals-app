import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfirmLegacyMapping, LegacyMappingRequired } from '@innovo/contracts';
import { sameProjectCode } from '@innovo/domain';
import { LEGACY_FIELD_LABELS, LEGACY_PROFILES, type LegacyAutoResult, type LegacyField, type LegacyLogType, type LegacyMapping } from '@innovo/importer';
import { CLOCK, type Clock } from '../../../platform/clock';
import { RegisterUpload, SOURCE_FILES, type SourceFilesPort } from '../../integrations/sharepoint';
import { LegacyMappingInvalidError, LegacyUploadNotFoundError, ProjectNotFoundError } from '../domain/errors';
import { assertNotSwitched } from './legacy-checks';
import { mappingRequiredView } from './legacy-detection-view';
import {
  FILE_REPOSITORY,
  IMPORT_AUDIT,
  LEGACY_MAPPINGS,
  PENDING_UPLOADS,
  PROJECTS_DIRECTORY,
  type Actor,
  type FileRepository,
  type ImportAudit,
  type LegacyMappings,
  type PendingUploads,
  type ProjectRef,
  type ProjectsDirectory,
} from './ports';
import { SyncFile } from './sync-file.use-case';
import type { LegacyRequest, SyncOutcome, SyncRequest } from './sync-request';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

export interface LegacyUploadInput {
  readonly actor: Actor;
  readonly projectId: string;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  /** SD or MS: there is no old-format As Built log (D41). */
  readonly logType: LegacyLogType;
  /** Set: read with that registered profile (ADR-0011). Null: automatic. */
  readonly profileId: string | null;
  readonly replacesFileId: string | null;
  readonly dryRun: boolean;
  /** The one-step import (D30): the uploader's Import is the confirmation, and the project may be new. */
  readonly ownUpload?: boolean;
  readonly createdProject?: boolean;
}

export type LegacyUploadOutcome =
  | { readonly kind: 'run'; readonly outcome: SyncOutcome }
  | { readonly kind: 'mapping-required'; readonly value: LegacyMappingRequired }
  | { readonly kind: 'rejected'; readonly rejection: { readonly code: string; readonly message: string } };

/**
 * Legacy upload for ANY project (D23): a registered profile of the project wins, then the project's saved mapping, then
 * the detected layout. A layout that is not complete is not imported: the answer asks the admin for the mapping, and the
 * upload is kept for 24 hours so the confirmation does not need the file again. A confirmed or detected mapping is saved
 * as the project's profile (data, audited) and used automatically from then on.
 */
@Injectable()
export class LegacyUpload {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(LEGACY_MAPPINGS) private readonly mappings: LegacyMappings,
    @Inject(PENDING_UPLOADS) private readonly pending: PendingUploads,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(RegisterUpload) private readonly keep: RegisterUpload,
    @Inject(SyncFile) private readonly sync: SyncFile,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
  ) {}

  async upload(input: LegacyUploadInput): Promise<LegacyUploadOutcome> {
    const project = await this.project(input.projectId);
    if (input.profileId !== null) return this.run(input, { profileId: input.profileId, mapping: null, replacesFileId: input.replacesFileId });
    assertNotSwitched((await this.files.activeUnified(project.id, input.logType)).length > 0);
    const known = await this.registeredProfile(input, project);
    if (known !== null) return this.run(input, { profileId: known, mapping: null, replacesFileId: input.replacesFileId });
    const saved = await this.mappings.find(project.code, input.logType);
    if (saved !== null && (await this.fits(input, project, saved))) return this.run(input, { profileId: null, mapping: saved, replacesFileId: input.replacesFileId });
    return this.detect(input, project);
  }

  /** The admin's confirmed mapping: validated against the stored upload, saved, and imported. */
  async confirm(actor: Actor, projectId: string, body: ConfirmLegacyMapping): Promise<SyncOutcome> {
    await this.project(projectId);
    const pending = await this.pending.find(body.uploadId, projectId, this.clock.now());
    if (pending === null) throw new LegacyUploadNotFoundError(body.uploadId);
    const bytes = await this.sources.download(pending.storageKey);
    const input: LegacyUploadInput = { actor, projectId, fileName: pending.fileName, bytes, logType: body.logType, profileId: null, replacesFileId: body.replacesFileId ?? null, dryRun: false };
    const outcome = await this.importWithMapping(input, this.checkedMapping(body));
    await this.pending.delete(body.uploadId);
    return outcome;
  }

  /** Validates the mapping against the file, saves it as the project's legacy profile (audited), and imports. */
  async importWithMapping(input: LegacyUploadInput, mapping: LegacyMapping): Promise<SyncOutcome> {
    const project = await this.project(input.projectId);
    const probe = await this.auto(input, project, mapping);
    if (probe.kind === 'rejected') throw new LegacyMappingInvalidError(probe.rejection.message, probe.rejection.names ?? []);
    await this.saveMapping(project, mapping, input.actor);
    return this.sync.execute(this.request(input, { profileId: null, mapping, replacesFileId: input.replacesFileId }));
  }

  private async project(projectId: string): Promise<ProjectRef> {
    const project = await this.projects.findById(projectId);
    if (project === null) throw new ProjectNotFoundError(projectId);
    return project;
  }

  /** A registered profile of this project and log that reads the file (a mismatch is a rejection, not a read). */
  private registeredProfile(input: LegacyUploadInput, project: ProjectRef): Promise<string | null> {
    const candidates = LEGACY_PROFILES.filter((p) => sameProjectCode(p.project, project.code) && p.logType === input.logType);
    if (candidates.length === 0) return Promise.resolve(null);
    return this.reader.read('legacyProfileProbe', { bytes: input.bytes, profileIds: candidates.map((p) => p.id) });
  }

  private async fits(input: LegacyUploadInput, project: ProjectRef, mapping: LegacyMapping): Promise<boolean> {
    return (await this.auto(input, project, mapping)).kind === 'imported';
  }

  /** The generic legacy reader with a mapping (or the detection when null), in a worker thread (L7). */
  private auto(input: LegacyUploadInput, project: ProjectRef, mapping: LegacyMapping | null): Promise<LegacyAutoResult> {
    return this.reader.read('legacyAuto', { bytes: input.bytes, projectCode: project.code, logType: input.logType, mapping });
  }

  private async detect(input: LegacyUploadInput, project: ProjectRef): Promise<LegacyUploadOutcome> {
    const found = await this.auto(input, project, null);
    if (found.kind === 'rejected') return { kind: 'rejected', rejection: found.rejection };
    if (found.kind === 'imported') {
      await this.saveMapping(project, found.mapping, input.actor);
      return this.run(input, { profileId: null, mapping: found.mapping, replacesFileId: input.replacesFileId });
    }
    const stored = await this.keep.execute(input.bytes);
    const uploadId = randomUUID();
    const view = mappingRequiredView({ uploadId, fileName: input.fileName, logType: input.logType, detection: found.detection });
    if (view === null) {
      const message = `No sheet of the file looks like a ${input.logType === 'SD' ? 'Shop Drawing' : 'Material'} log (no header row with a Submittal Ref. was found).`;
      return { kind: 'rejected', rejection: { code: 'LEGACY_PROFILE_NOT_RECOGNISED', message } };
    }
    await this.pending.save({ uploadId, projectId: project.id, fileName: input.fileName, logType: input.logType, storageKey: stored.sourceFileRef, createdAt: this.clock.now().toISOString() });
    return { kind: 'mapping-required', value: view };
  }

  checkedMapping(body: Pick<ConfirmLegacyMapping, 'sheet' | 'headerRow' | 'logType' | 'columns'>): LegacyMapping {
    const unknown = Object.keys(body.columns).filter((field) => !(field in LEGACY_FIELD_LABELS));
    if (unknown.length > 0) throw new LegacyMappingInvalidError(`Unknown fields: ${unknown.join(', ')}`, unknown);
    return { sheet: body.sheet, headerRow: body.headerRow, logType: body.logType, columns: body.columns as Partial<Record<LegacyField, string>> };
  }

  private async saveMapping(project: ProjectRef, mapping: LegacyMapping, actor: Actor): Promise<void> {
    const { profileId, version } = await this.mappings.save(project.code, mapping, actor.userId);
    await this.audit.record({
      projectId: project.id,
      actorId: actor.userId,
      action: 'legacy.mapping.saved',
      runId: profileId,
      // The whole mapping, so an overwritten version can be rebuilt from the audit trail.
      detail: { version, logType: mapping.logType, sheet: mapping.sheet, headerRow: mapping.headerRow, columns: { ...mapping.columns } },
    });
  }

  private async run(input: LegacyUploadInput, legacy: LegacyRequest): Promise<LegacyUploadOutcome> {
    return { kind: 'run', outcome: await this.sync.execute(this.request(input, legacy)) };
  }

  private request(input: LegacyUploadInput, legacy: LegacyRequest): SyncRequest {
    return {
      actor: input.actor,
      projectId: input.projectId,
      fileName: input.fileName,
      bytes: input.bytes,
      logType: input.logType,
      dryRun: input.dryRun,
      trigger: 'UPLOAD',
      origin: 'LEGACY_UPLOAD',
      // A manual upload always imports, identical bytes included (as commit-import).
      force: true,
      failIfBusy: false,
      sharepoint: null,
      legacy,
      ...(input.ownUpload === true ? { ownUpload: true } : {}),
      ...(input.createdProject === true ? { createdProject: true } : {}),
    };
  }
}
