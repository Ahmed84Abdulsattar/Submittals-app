import type { AnalysedProject, LegacyLogType, LogType, UploadAnalysis } from '@innovo/contracts';
import { isPlaceholderProjectCode, sameProjectCode } from '@innovo/domain';
import {
  detectFile,
  workbookSheets,
  LEGACY_PROFILES,
  importLegacy,
  importLegacyAuto,
  type FileRejection,
  type LegacyDetection,
  type LegacyImportResult,
} from '@innovo/importer';
import { notMep, reviewOf, skippedOf } from './analysis-rows';
import { blockFields, blockedReasonOf } from './analysis-block';
import { can, canSee } from '../auth';
import type { HandlerContext } from '../context';
import { notFound } from '../problem';
import type { StoredProject, StoredUser } from '../stored';
import { detectedSheetOf, fieldsOf } from './legacy-generic';
import type { ParsedFile } from './parsed-file';
import { loadProjectData } from '../model/project-data';
import { parseUnified } from './parse';
import { planFile } from './plan-file';
import { liveLegacy, unifiedRows } from './service';
import { storeImportUpload } from './import-uploads';
import { olderFields } from './older-file';

/** Analyse step of the one-step import (D30): reads any .xlsx, writes nothing but the stored upload (24 h). */

/** Rejections that mean "not a unified log": the file may still be an old-format log. */
const NOT_UNIFIED = new Set(['PROFILE_NOT_RECOGNISED', 'SHEET_NOT_FOUND', 'HEADER_ROW_EMPTY']);

interface Change {
  readonly new: number;
  readonly changed: number;
  readonly unchanged: number;
  readonly removed: number;
}

const allNew = (rows: number): Change => ({ new: rows, changed: 0, unchanged: 0, removed: 0 });

/** What the commit would do to the project's current rows of the log (everything is new for a new project). */
async function changeOf(
  ctx: HandlerContext,
  parsed: ParsedFile,
  project: AnalysedProject,
): Promise<Change> {
  const stored = (await ctx.db.projects()).find((p) => p.id === project.projectId);
  if (stored === undefined) return allNew(parsed.records.length);
  const { rows } = await loadProjectData(ctx.db, stored);
  const plan = planFile(
    parsed,
    unifiedRows(rows, parsed.logType),
    liveLegacy(rows, parsed.logType),
  );
  return {
    new: plan.added.length,
    changed: plan.changed.length,
    unchanged: plan.unchanged.length,
    removed: plan.removed.length,
  };
}

const countOf = (parsed: ParsedFile, change: Change) => ({
  rows: parsed.records.length,
  ...change,
  skipped: notMep(parsed.skipped).length,
  toReview: parsed.review.length,
  warnings: parsed.warnings.length,
  mepExcluded: parsed.mepExcluded,
});

function projectOf(
  projects: readonly StoredProject[],
  user: StoredUser,
  code: string | null,
  name: string | null,
): AnalysedProject {
  const found = code === null ? undefined : projects.find((p) => sameProjectCode(p.code, code));
  // A project the caller cannot open answers as if it did not exist (same as the register routes).
  if (found !== undefined && !canSee(user, found)) throw notFound(`Project "${found.code}"`);
  return {
    code,
    name: found?.name ?? name,
    exists: found !== undefined,
    projectId: found?.id ?? null,
  };
}

const refused = (
  fileName: string,
  code: Extract<UploadAnalysis, { outcome: 'REFUSED' }>['code'],
  message: string,
  project: AnalysedProject | null,
  logType: LogType | null,
): UploadAnalysis => ({ outcome: 'REFUSED', fileName, code, message, project, logType });

async function unifiedAnalysis(
  ctx: HandlerContext,
  user: StoredUser,
  fileName: string,
  bytes: Uint8Array,
  parsed: ParsedFile,
): Promise<UploadAnalysis> {
  const header = parsed.project;
  const project = projectOf(
    await ctx.db.projects(),
    user,
    header?.code ?? null,
    header?.name ?? null,
  );
  if (project.code !== null && isPlaceholderProjectCode(project.code))
    return refused(
      fileName,
      'PROJECT_CODE_PLACEHOLDER',
      `Project Code "${project.code}" is still the template placeholder. Enter the real code in cell C4 and upload again.`,
      project,
      parsed.logType,
    );
  const stored = await storeImportUpload(ctx, { fileName, bytes, format: 'UNIFIED' });
  const blocked = await blockedReasonOf(ctx, project, 'UNIFIED', parsed.logType);
  return {
    outcome: 'READY',
    ...stored,
    fileName,
    format: 'UNIFIED',
    logType: parsed.logType,
    project,
    counts: countOf(parsed, await changeOf(ctx, parsed, project)),
    fileWarnings: parsed.fileWarnings.map((w) => ({ code: w.code, message: w.message })),
    sheets: workbookSheets(bytes, parsed.sheet),
    skippedRows: skippedOf(parsed.sheet, parsed.skipped),
    reviewRows: reviewOf(parsed.sheet, parsed.review),
    ...blockFields(blocked, project.exists || can(user, 'projects:approve')),
    ...(await olderFields(ctx, project, parsed)),
  };
}

type LegacyTry = ReturnType<typeof importLegacyAuto>;

/** The legacy importer insists on a project code; the file's own (when it names one) comes back in the mismatch message. */
function tryLegacy(
  bytes: Uint8Array,
  logType: LegacyLogType,
): { result: LegacyTry; code: string | null } {
  const options = { sourceFileId: 'analyse', logType, mapping: null };
  const first = importLegacyAuto(bytes, { ...options, projectCode: '-' });
  if (first.kind !== 'rejected' || first.rejection.code !== 'PROJECT_CODE_MISMATCH')
    return { result: first, code: null };
  const named = /belongs to project (.+?), not/.exec(first.rejection.message)?.[1] ?? null;
  if (named === null) return { result: first, code: null };
  return { result: importLegacyAuto(bytes, { ...options, projectCode: named }), code: named };
}

function detectedLogType(detection: LegacyDetection): LegacyLogType {
  return detection.sheets[0]?.logType ?? detection.logType;
}

interface LegacyInput {
  readonly ctx: HandlerContext;
  readonly user: StoredUser;
  readonly fileName: string;
  readonly bytes: Uint8Array;
}

/** A project hint for the form: the code the file names, else the first word of the file name. */
const hintCode = (fileName: string, named: string | null): string | null => {
  const word = named ?? /^[A-Za-z0-9][A-Za-z0-9._]*/.exec(fileName)?.[0] ?? null;
  return word !== null && !isPlaceholderProjectCode(word) ? word : null;
};

async function legacyMappingAnalysis(
  input: LegacyInput,
  detection: LegacyDetection,
  code: string | null,
): Promise<UploadAnalysis | null> {
  const { ctx, user, fileName, bytes } = input;
  const first = detection.sheets[0];
  if (first === undefined) return null;
  const logType = detectedLogType(detection);
  const stored = await storeImportUpload(ctx, { fileName, bytes, format: 'LEGACY' });
  return {
    outcome: 'MAPPING_REQUIRED',
    ...stored,
    fileName,
    format: 'LEGACY',
    logType,
    project: projectOf(await ctx.db.projects(), user, hintCode(fileName, code), null),
    sheet: first.sheet,
    sheets: detection.sheets.map(detectedSheetOf),
    fields: fieldsOf(logType),
    canCommit: can(user, 'legacy:import'),
  };
}

async function legacyReadyAnalysis(
  input: LegacyInput,
  imported: { result: LegacyImportResult; mapping: { sheet: string; logType: LogType } },
  code: string | null,
): Promise<UploadAnalysis> {
  const { ctx, user, fileName, bytes } = input;
  const { records, skipped, review, warnings, fileWarnings, summary } = imported.result;
  const { sheet } = imported.mapping;
  const stored = await storeImportUpload(ctx, { fileName, bytes, format: 'LEGACY' });
  const project = projectOf(await ctx.db.projects(), user, code, null);
  const blocked = await blockedReasonOf(ctx, project, 'LEGACY', imported.mapping.logType);
  return {
    outcome: 'READY',
    ...stored,
    fileName,
    format: 'LEGACY',
    logType: imported.mapping.logType,
    project,
    counts: {
      rows: records.length,
      ...allNew(records.length),
      skipped: notMep(skipped).length,
      toReview: review.length,
      warnings: warnings.length,
      mepExcluded: summary.mepExcluded,
    },
    fileWarnings: fileWarnings.map((w) => ({ code: w.code, message: w.message })),
    sheets: workbookSheets(bytes, sheet),
    skippedRows: skippedOf(sheet, skipped),
    reviewRows: reviewOf(sheet, review),
    ...blockFields(blocked, can(user, 'legacy:import')),
  };
}

/** An old log of a registered project is read by its position-based profile, before any detection (ADR-0011 A3). */
async function registeredAnalysis(input: LegacyInput): Promise<UploadAnalysis | null> {
  const found = detectFile(input.bytes, input.fileName);
  if (found.kind !== 'LEGACY' || found.profileId === null) return null;
  const result = importLegacy(input.bytes, { profileId: found.profileId, sourceFileId: 'analyse' });
  const profile = LEGACY_PROFILES.find((p) => p.id === found.profileId);
  if (result.rejection !== null || profile === undefined) return null;
  return legacyReadyAnalysis(
    input,
    { result, mapping: { sheet: profile.sheet, logType: profile.logType } },
    found.projectCode,
  );
}

async function legacyAnalysis(
  input: LegacyInput,
  unifiedRejection: FileRejection,
): Promise<UploadAnalysis> {
  const registered = await registeredAnalysis(input);
  if (registered !== null) return registered;
  let attempt = tryLegacy(input.bytes, 'SD');
  if (attempt.result.kind === 'mapping-required') {
    const real = detectedLogType(attempt.result.detection);
    if (real !== 'SD') attempt = tryLegacy(input.bytes, real);
  }
  const { result, code } = attempt;
  const { fileName } = input;
  if (result.kind === 'rejected')
    return refused(fileName, result.rejection.code, result.rejection.message, null, null);
  if (result.kind === 'imported') {
    // As the real API: when the columns do not tell SD from MS, the admin confirms the log type first (D30).
    const found = detectFile(input.bytes, input.fileName);
    const undecided = found.kind === 'LEGACY' && !found.logTypeDetected ? found.detection : null;
    if (undecided === null) return legacyReadyAnalysis(input, result, code);
    return (
      (await legacyMappingAnalysis(input, undecided, code)) ??
      legacyReadyAnalysis(input, result, code)
    );
  }
  return (
    (await legacyMappingAnalysis(input, result.detection, code)) ??
    refused(fileName, unifiedRejection.code, unifiedRejection.message, null, null)
  );
}

/** POST /imports/analyse: unified first; a file that is not a unified log is tried as an old-format log. */
export async function analyseUpload(
  ctx: HandlerContext,
  user: StoredUser,
  fileName: string,
  bytes: Uint8Array,
): Promise<UploadAnalysis> {
  const parsed = parseUnified(bytes, {
    reportDate: ctx.today(),
    expectedProjectCode: null,
    expectedLogType: null,
  });
  if (parsed.rejection === null) return unifiedAnalysis(ctx, user, fileName, bytes, parsed);
  if (NOT_UNIFIED.has(parsed.rejection.code))
    return legacyAnalysis({ ctx, user, fileName, bytes }, parsed.rejection);
  return refused(fileName, parsed.rejection.code, parsed.rejection.message, null, null);
}
