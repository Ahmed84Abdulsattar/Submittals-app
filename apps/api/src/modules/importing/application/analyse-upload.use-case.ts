import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { UPLOAD_TTL_HOURS, type AnalysisRefusalCode, type UploadAnalysis } from '@innovo/contracts';
import { isPlaceholderProjectCode, type LogType } from '@innovo/domain';
import { planSync, type FileRejection, type LegacyLogType, type WorkbookSheetInfo } from '@innovo/importer';
import { CLOCK, type Clock } from '../../../platform/clock';
import { RegisterUpload } from '../../integrations/sharepoint';
import { blockedReasonOf } from './analysis-block';
import { soleActiveLegacy } from './legacy-replace';
import { mappingRequiredView } from './legacy-detection-view';
import { olderThanInUse } from './older-file';
import type { ParsedFile } from './parse-file';
import {
  FILE_REPOSITORY,
  IMPORT_SETTINGS,
  PENDING_UPLOADS,
  PROJECTS_DIRECTORY,
  PROJECT_VISIBILITY,
  RUN_REPOSITORY,
  SYNC_ROWS,
  type Actor,
  type FileRepository,
  type ImportSettings,
  type PendingUploads,
  type ProjectRef,
  type ProjectVisibility,
  type ProjectsDirectory,
  type RunRepository,
  type SyncRows,
} from './ports';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

const ROWS_SHOWN = 100;
const HOUR_MS = 60 * 60 * 1000;

type Ready = Extract<UploadAnalysis, { outcome: 'READY' }>;

interface ReadFile {
  readonly format: 'UNIFIED' | 'LEGACY';
  readonly parsed: ParsedFile;
  readonly code: string | null;
  readonly name: string | null;
}

/**
 * Step 1 of the one-step import (D30): any .xlsx is read as a dry run and NOTHING is written to the register. The detection
 * decides format, log type and project from the file itself; the file is kept for 24 hours so the commit does not need it
 * again. Refused files are not kept.
 */
@Injectable()
export class AnalyseUpload {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(PROJECT_VISIBILITY) private readonly visibility: ProjectVisibility,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(PENDING_UPLOADS) private readonly pending: PendingUploads,
    @Inject(IMPORT_SETTINGS) private readonly settings: ImportSettings,
    @Inject(RegisterUpload) private readonly keep: RegisterUpload,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
  ) {}

  async execute(actor: Actor, fileName: string, bytes: Uint8Array): Promise<UploadAnalysis> {
    // Detection, parse and sheet list in a worker thread (security review L7): the event loop stays free.
    const read = await this.reader.read('analyse', { bytes, fileName, reportDate: this.clock.today() });
    if (read.kind === 'REFUSED') return refused(fileName, read.rejection, null, null);
    const file = { fileName, bytes, sheets: read.sheets };
    if (read.kind === 'UNIFIED') {
      const { parsed } = read;
      return this.checked(actor, file, { format: 'UNIFIED', parsed, code: parsed.project?.code ?? null, name: parsed.project?.name ?? null });
    }
    const { detected, parsed } = read;
    const code = detected.projectCode;
    if (parsed === null) return this.mappingRequired(actor, file, detected.logType, detected.detection, code);
    return this.checked(actor, file, { format: 'LEGACY', parsed, code, name: parsed.projectName });
  }

  private async checked(actor: Actor, file: UploadFile, read: ReadFile): Promise<UploadAnalysis> {
    const { parsed, code } = read;
    if (parsed.rejection !== null) return refused(file.fileName, parsed.rejection, await this.projectInfo(code, read.name), parsed.logType);
    if (code !== null && isPlaceholderProjectCode(code)) {
      const rejection = { code: 'PROJECT_CODE_PLACEHOLDER', message: `The Project Code "${code}" is the template placeholder. Enter the project's real code in the file.` } as const;
      return refused(file.fileName, rejection, { code, name: read.name, exists: false, projectId: null }, parsed.logType);
    }
    const existing = await this.visibleProject(actor, code);
    const counts = await this.counts(existing, parsed);
    const blocked = await blockedReasonOf(this.files, existing, read.format, parsed.logType);
    const older = await olderThanInUse(this.files, this.runs, existing, parsed);
    const { uploadId, expiresAt } = await this.keepUpload(actor, file, { projectId: existing?.id ?? null, logType: parsed.logType, format: read.format, projectName: read.name });
    return {
      outcome: 'READY',
      uploadId,
      expiresAt,
      fileName: file.fileName,
      format: read.format,
      logType: parsed.logType,
      project: { code, name: read.name, exists: existing !== null, projectId: existing?.id ?? null },
      counts,
      fileWarnings: parsed.fileWarnings.map((w) => ({ code: w.code, message: w.message })),
      sheets: [...file.sheets],
      skippedRows: parsed.skipped
        .filter((s) => s.reason !== 'MEP_EXCLUDED')
        .slice(0, ROWS_SHOWN)
        .map((s) => ({ sheet: parsed.sheet, row: s.row, ref: s.ref, reason: s.reason, fields: [...s.fields] })),
      reviewRows: parsed.review.slice(0, ROWS_SHOWN).map((r) => ({ sheet: parsed.sheet, row: Math.max(1, r.row), ref: r.ref, fields: [...r.missing] })),
      canCommit: blocked === null && canCommit(actor, read.format, existing),
      ...(blocked === null ? {} : { blockedReason: blocked }),
      ...(older === null ? {} : { olderThanInUse: older }),
    };
  }

  private async mappingRequired(actor: Actor, file: UploadFile, logType: LegacyLogType, detection: Parameters<typeof mappingRequiredView>[0]['detection'] | null, code: string | null): Promise<UploadAnalysis> {
    if (detection === null) return refused(file.fileName, { code: 'LEGACY_PROFILE_NOT_RECOGNISED', message: 'The file could not be read.' }, null, logType);
    const { uploadId, expiresAt } = await this.keepUpload(actor, file, { projectId: null, logType, format: 'LEGACY' });
    const view = mappingRequiredView({ uploadId, fileName: file.fileName, logType, detection });
    if (view === null) return refused(file.fileName, { code: 'LEGACY_PROFILE_NOT_RECOGNISED', message: 'No sheet of the file looks like a log.' }, null, logType);
    return { ...view, format: 'LEGACY', project: await this.projectInfo(code, null), expiresAt, canCommit: actor.permissions.has('legacy:import') };
  }

  private async keepUpload(actor: Actor, file: UploadFile, about: { projectId: string | null; logType: LogType; format: 'UNIFIED' | 'LEGACY'; projectName?: string | null }) {
    const stored = await this.keep.execute(file.bytes);
    const now = this.clock.now();
    const uploadId = randomUUID();
    await this.pending.save({ uploadId, fileName: file.fileName, storageKey: stored.sourceFileRef, createdAt: now.toISOString(), uploadedBy: actor.userId, ...about });
    return { uploadId, expiresAt: new Date(now.getTime() + UPLOAD_TTL_HOURS * HOUR_MS).toISOString() };
  }

  private async projectInfo(code: string | null, name: string | null): Promise<Ready['project'] | null> {
    if (code === null) return null;
    const found = await this.projects.findByCode(code);
    return { code, name, exists: found !== null, projectId: found?.id ?? null };
  }

  private async visibleProject(actor: Actor, code: string | null): Promise<ProjectRef | null> {
    const found = code === null ? null : await this.projects.findByCode(code);
    return found !== null && (actor.userId === null || (await this.visibility.canSee(actor, found.id))) ? found : null;
  }

  /** What the import would do to the rows of the project (nothing exists yet: every row is new). */
  private async counts(project: ProjectRef | null, parsed: ParsedFile): Promise<Ready['counts']> {
    const mep = parsed.mepExcluded;
    const skipped = parsed.skipped.filter((s) => s.reason !== 'MEP_EXCLUDED').length;
    const base = { rows: parsed.records.length, skipped, toReview: parsed.review.length, warnings: parsed.warnings.length, mepExcluded: mep };
    if (project === null) return { ...base, new: parsed.records.length, changed: 0, unchanged: 0, removed: 0 };
    const unified = parsed.source === 'UNIFIED';
    const previous = await this.rows.loadForPlan({
      projectId: project.id,
      logType: parsed.logType,
      source: parsed.source,
      sourceFileId: unified ? null : await soleActiveLegacy(this.files, project.id, parsed.logType),
    });
    const legacyLive = unified ? (await this.rows.countLiveLegacy(project.id, parsed.logType)).rows : 0;
    const plan = planSync(previous, parsed, { thresholds: this.settings, legacyLive });
    return { ...base, new: plan.added.length, changed: plan.changed.length, unchanged: plan.unchanged.length, removed: plan.removed.length };
  }
}

interface UploadFile {
  readonly fileName: string;
  readonly bytes: Uint8Array;
  /** The sheets of the workbook, read with the parse. */
  readonly sheets: readonly WorkbookSheetInfo[];
}

/** A legacy file needs `legacy:import`; an unknown project needs an admin (D30). */
function canCommit(actor: Actor, format: 'UNIFIED' | 'LEGACY', project: ProjectRef | null): boolean {
  if (format === 'LEGACY' && !actor.permissions.has('legacy:import')) return false;
  return project !== null || actor.isAdmin;
}

function refused(fileName: string, rejection: FileRejection | { code: 'PROJECT_CODE_PLACEHOLDER'; message: string }, project: Ready['project'] | null, logType: LogType | null): UploadAnalysis {
  return { outcome: 'REFUSED', fileName, code: rejection.code as AnalysisRefusalCode, message: rejection.message, project, logType };
}
