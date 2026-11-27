import type {
  DetectedSheet,
  LegacyFieldInfo,
  LegacyLogType,
  LegacyMappingRequired,
} from '@innovo/contracts';
import {
  LEGACY_CORE_REQUIRED,
  LEGACY_FIELD_LABELS,
  LEGACY_PROFILES,
  importLegacy,
  importLegacyAuto,
  type LegacyDetection,
  type LegacyMapping,
} from '@innovo/importer';
import { sameProjectCode } from '@innovo/domain';
import type { HandlerContext } from '../context';
import { loadProjectData } from '../model/project-data';
import { MockProblem, conflict, notFound } from '../problem';
import type { StoredProject } from '../stored';
import {
  commitLegacy,
  hasSwitched,
  parsedFromLegacy,
  rejectedLegacy,
  syncLegacyFile,
  type LegacyRequest,
} from './legacy';
import type { ParsedFile } from './parsed-file';
import type { SyncOutcome } from './service';

/** Generic legacy import (D23): any project, any layout, the mapping is detected or confirmed by the admin. */

const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const blobKeyOf = (uploadId: string): string => `legacy-upload:${uploadId}`;

export interface GenericRequest extends Omit<LegacyRequest, 'profileId'> {
  /** The admin's confirmed mapping; null = use the project's saved one, else detect. */
  readonly mapping: LegacyMapping | null;
}

export type GenericOutcome =
  | { readonly kind: 'outcome'; readonly outcome: SyncOutcome }
  | { readonly kind: 'mapping-required'; readonly body: LegacyMappingRequired };

const requiredFieldsOf = (logType: LegacyLogType): ReadonlySet<string> =>
  new Set([...LEGACY_CORE_REQUIRED, logType === 'SD' ? 'title' : 'materialDescription']);

export function fieldsOf(logType: LegacyLogType): LegacyFieldInfo[] {
  const required = requiredFieldsOf(logType);
  return Object.entries(LEGACY_FIELD_LABELS).map(([field, label]) => ({
    field,
    label,
    required: required.has(field),
  }));
}

export function detectedSheetOf(sheet: LegacyDetection['sheets'][number]): DetectedSheet {
  return {
    name: sheet.sheet,
    headerRow: sheet.headerRow,
    logType: sheet.logType,
    headers: sheet.headers.map((h) => ({
      column: h.column + 1,
      letter: columnLetter(h.column),
      header: h.header,
    })),
    proposed: Object.fromEntries(
      [...sheet.mapped].map(([field, column]) => [field, column.header]),
    ),
    missing: [...sheet.missing],
    sampleRows: sheet.sampleRows.map((row) => [...row]),
  };
}

function columnLetter(zeroBased: number): string {
  let n = zeroBased + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

async function savedMapping(
  ctx: HandlerContext,
  project: StoredProject,
  logType: LegacyLogType,
): Promise<LegacyMapping | null> {
  const saved = (await ctx.db.all(project.id, 'legacyMappings')).find((m) => m.logType === logType);
  return saved === undefined
    ? null
    : {
        sheet: saved.sheet,
        headerRow: saved.headerRow,
        logType,
        columns: saved.columns as LegacyMapping['columns'],
      };
}

async function storeUpload(
  ctx: HandlerContext,
  project: StoredProject,
  req: GenericRequest,
): Promise<string> {
  const id = ctx.newId();
  await ctx.db.putBlob(blobKeyOf(id), req.bytes);
  const all = await ctx.db.all(project.id, 'legacyUploads');
  const fresh = all.filter(
    (u) => Date.parse(u.createdAt) > Date.parse(ctx.nowIso()) - UPLOAD_TTL_MS,
  );
  await ctx.db.save(project.id, 'legacyUploads', [
    ...fresh,
    {
      id,
      fileName: req.fileName,
      logType: req.logType,
      replacesFileId: req.replacesFileId,
      createdAt: ctx.nowIso(),
    },
  ]);
  return id;
}

/** The stored upload of a mapping confirmation, or 404 when it is unknown or older than 24 hours. */
export async function loadUpload(ctx: HandlerContext, project: StoredProject, uploadId: string) {
  const upload = (await ctx.db.all(project.id, 'legacyUploads')).find((u) => u.id === uploadId);
  const bytes = upload === undefined ? null : await ctx.db.blob(blobKeyOf(uploadId));
  if (
    upload === undefined ||
    bytes === null ||
    Date.parse(upload.createdAt) < Date.parse(ctx.nowIso()) - UPLOAD_TTL_MS
  )
    throw notFound(`Upload "${uploadId}"`);
  return { upload, bytes };
}

export async function dropUpload(ctx: HandlerContext, project: StoredProject, uploadId: string) {
  await ctx.db.deleteBlob(blobKeyOf(uploadId));
  const all = await ctx.db.all(project.id, 'legacyUploads');
  await ctx.db.save(
    project.id,
    'legacyUploads',
    all.filter((u) => u.id !== uploadId),
  );
}

async function saveMapping(ctx: HandlerContext, project: StoredProject, m: LegacyMapping) {
  const others = (await ctx.db.all(project.id, 'legacyMappings')).filter(
    (x) => x.logType !== m.logType,
  );
  await ctx.db.save(project.id, 'legacyMappings', [
    ...others,
    {
      id: ctx.newId(),
      logType: m.logType,
      sheet: m.sheet,
      headerRow: m.headerRow,
      columns: { ...m.columns } as Record<string, string>,
      savedAt: ctx.nowIso(),
    },
  ]);
}

function rejectedParsed(code: string, message: string, logType: LegacyLogType): ParsedFile {
  const empty = parsedFromLegacy(
    {
      profile: null,
      records: [],
      skipped: [],
      review: [],
      warnings: [],
      fileWarnings: [],
      rejection: null,
      projectName: null,
      summary: {
        drawingRows: 0,
        rowsImported: 0,
        rowsSkipped: 0,
        rowsInReview: 0,
        reviewSourceRows: 0,
        mepExcluded: 0,
        warningsByCode: {},
      },
    },
    '',
    logType,
  );
  return { ...empty, rejection: { code, message } as ParsedFile['rejection'] };
}

const withProfile = (req: GenericRequest): LegacyRequest => ({
  fileName: req.fileName,
  bytes: req.bytes,
  logType: req.logType,
  profileId: '',
  replacesFileId: req.replacesFileId,
  dryRun: req.dryRun,
  uploadedBy: req.uploadedBy ?? null,
});

type Auto = Exclude<ReturnType<typeof importLegacyAuto>, { kind: 'imported' }>;

/** A rejected file (or no sheet that looks like a log): a REJECTED run, answered 422 by the route. */
async function rejection(
  ctx: HandlerContext,
  project: StoredProject,
  req: GenericRequest,
  code: string,
  message: string,
): Promise<GenericOutcome> {
  const parsed = rejectedParsed(code, message, req.logType);
  return { kind: 'outcome', outcome: await rejectedLegacy(ctx, project, withProfile(req), parsed) };
}

/** Everything that is not an import: the detection to complete, or a rejection (a bad confirmed mapping is a 400). */
async function notImported(
  ctx: HandlerContext,
  project: StoredProject,
  req: GenericRequest,
  auto: Auto,
): Promise<GenericOutcome> {
  if (auto.kind === 'rejected') {
    const { code, message } = auto.rejection;
    if (code === 'LEGACY_MAPPING_INVALID' && req.mapping !== null)
      throw new MockProblem('VALIDATION_FAILED', message, [
        { path: 'columns', message, code: 'LEGACY_MAPPING_INVALID' },
      ]);
    return rejection(ctx, project, req, code, message);
  }
  const { sheets } = auto.detection;
  const first = sheets[0];
  if (first === undefined)
    return rejection(
      ctx,
      project,
      req,
      'HEADER_ROW_EMPTY',
      'No sheet of the file looks like a submittal log.',
    );
  const uploadId = req.dryRun ? ctx.newId() : await storeUpload(ctx, project, req);
  const body: LegacyMappingRequired = {
    outcome: 'MAPPING_REQUIRED',
    uploadId,
    fileName: req.fileName,
    logType: req.logType,
    sheet: first.sheet,
    sheets: sheets.map(detectedSheetOf),
    fields: fieldsOf(req.logType),
  };
  return { kind: 'mapping-required', body };
}

/** A registered profile of the project and log that reads the file wins over a saved mapping and over detection (ADR-0011 A3). */
function registeredProfileId(code: string, req: GenericRequest): string | null {
  const hit = LEGACY_PROFILES.filter(
    (p) => sameProjectCode(p.project, code) && p.logType === req.logType,
  ).find(
    (p) => importLegacy(req.bytes, { profileId: p.id, sourceFileId: 'probe' }).rejection === null,
  );
  return hit?.id ?? null;
}

/**
 * POST legacy-files without a profile, and POST legacy-mapping: imports with the confirmed or saved mapping, detects the
 * layout otherwise, and answers MAPPING_REQUIRED (nothing written) when a required field has no header.
 */
export async function syncLegacyGeneric(
  ctx: HandlerContext,
  project: StoredProject,
  req: GenericRequest,
): Promise<GenericOutcome> {
  const data = await loadProjectData(ctx.db, project);
  if (hasSwitched(data.rows, req.logType)) {
    throw conflict(
      'This project has switched to the unified file for this log; legacy uploads are closed.',
      'LEGACY_UPLOAD_REFUSED',
    );
  }
  const known = req.mapping === null ? registeredProfileId(project.code, req) : null;
  if (known !== null)
    return {
      kind: 'outcome',
      outcome: await syncLegacyFile(ctx, project, { ...req, profileId: known }),
    };
  const fileId = ctx.newId();
  const auto = importLegacyAuto(req.bytes, {
    sourceFileId: fileId,
    projectCode: project.code,
    logType: req.logType,
    mapping: req.mapping ?? (await savedMapping(ctx, project, req.logType)),
  });
  if (auto.kind !== 'imported') return notImported(ctx, project, req, auto);
  if (!req.dryRun && (req.mapping !== null || auto.detected))
    await saveMapping(ctx, project, auto.mapping);
  const parsed = parsedFromLegacy(auto.result, auto.mapping.sheet, req.logType);
  return {
    kind: 'outcome',
    outcome: await commitLegacy(ctx, data, parsed, withProfile(req), fileId),
  };
}
