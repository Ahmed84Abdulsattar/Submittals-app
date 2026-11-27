import type { CommitImport, LegacyLogType, LogType, ProblemCode } from '@innovo/contracts';
import { isPlaceholderProjectCode, sameProjectCode } from '@innovo/domain';
import { can, canSee } from '../auth';
import type { HandlerContext } from '../context';
import { MockProblem } from '../problem';
import { refuseArchived } from './archived';
import type { StoredProject, StoredUser } from '../stored';
import { dropImportUpload, loadImportUpload } from './import-uploads';
import { syncLegacyGeneric } from './legacy-generic';
import { parseUnified } from './parse';
import { EMPTY_LISTS } from './records';
import { syncUnifiedFile, type SyncOutcome } from './service';

/** Commit step of the one-step import (D30): imports the stored upload with the user's edited log type and project. */

const slug = (code: string): string =>
  code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

/** Every refusal names its rule in `errors[0].code` (same answer as the backend's importing interceptor). */
const refusal = (problem: ProblemCode, rule: string, message: string, path = '') =>
  new MockProblem(problem, message, [{ path, message, code: rule }]);

function newActiveProject(code: string, name: string): StoredProject {
  return {
    id: slug(code),
    code,
    name,
    client: null,
    consultant: null,
    mainContractor: null,
    status: 'ACTIVE',
    memberIds: [],
    reviewDaysRev0: 14,
    reviewDaysResubmission: 14,
    rejectionTarget: 0.1,
    lastSyncedAt: null,
    lists: EMPTY_LISTS,
  };
}

/** The existing project of the code, or a new ACTIVE one (admins only; the name is then required). */
async function resolveProject(
  ctx: HandlerContext,
  user: StoredUser,
  input: CommitImport,
): Promise<{ project: StoredProject; created: boolean }> {
  const projects = await ctx.db.projects();
  const found = projects.find((p) => sameProjectCode(p.code, input.projectCode));
  if (found !== undefined) {
    if (!canSee(user, found))
      throw refusal('NOT_FOUND', 'PROJECT_NOT_FOUND', `Project "${found.code}" was not found.`);
    return { project: found, created: false };
  }
  if (!can(user, 'projects:approve'))
    throw refusal(
      'FORBIDDEN',
      'NEW_PROJECT_NEEDS_ADMIN',
      'Only an admin can add a project by uploading its first log.',
    );
  if (input.projectName === undefined)
    throw refusal(
      'VALIDATION_FAILED',
      'PROJECT_NAME_REQUIRED',
      'Enter a name for the new project.',
      'projectName',
    );
  const project = newActiveProject(input.projectCode, input.projectName);
  if (projects.some((p) => p.id === project.id))
    throw refusal(
      'PROJECT_CODE_TAKEN',
      'PROJECT_CODE_TAKEN',
      `Project code "${input.projectCode}" is already in use.`,
    );
  await ctx.db.saveProject(project);
  return { project, created: true };
}

/** Old-format logs are SD or MS only (D41): an old-format file committed as As Built is a 400. */
function legacyLogTypeOf(logType: LogType): LegacyLogType {
  if (logType !== 'AB') return logType;
  throw refusal(
    'VALIDATION_FAILED',
    'LEGACY_AS_BUILT',
    'There is no old-format As Built log: upload the As Built file in the current template.',
    'logType',
  );
}

async function forgetProject(ctx: HandlerContext, project: StoredProject): Promise<void> {
  await ctx.db.saveProjects((await ctx.db.projects()).filter((p) => p.id !== project.id));
}

async function importIntoProject(
  ctx: HandlerContext,
  user: StoredUser,
  upload: Awaited<ReturnType<typeof loadImportUpload>>,
  input: CommitImport,
  target: { project: StoredProject; created: boolean },
): Promise<SyncOutcome> {
  const { project, created } = target;
  if (upload.format === 'UNIFIED')
    return syncUnifiedFile(ctx, {
      user,
      projectId: project.id,
      fileName: upload.fileName,
      bytes: upload.bytes,
      logType: input.logType,
      dryRun: false,
      trigger: 'UPLOAD',
      origin: 'UPLOAD',
      forceRun: false,
      createdProject: created,
    });
  const logType = legacyLogTypeOf(input.logType);
  const generic = await syncLegacyGeneric(ctx, project, {
    fileName: upload.fileName,
    bytes: upload.bytes,
    logType,
    replacesFileId: input.replacesFileId ?? null,
    dryRun: false,
    uploadedBy: { id: user.id, name: user.name },
    mapping: input.mapping === undefined ? null : { ...input.mapping, logType },
  });
  if (generic.kind === 'mapping-required')
    throw new MockProblem('VALIDATION_FAILED', 'The mapping is incomplete.', [
      { path: 'mapping', message: 'The mapping is incomplete.', code: 'LEGACY_MAPPING_INVALID' },
    ]);
  return generic.outcome;
}

/**
 * A current-template file belongs to the project of its cell C4: an edited Project Code that differs is refused before a
 * project is created (422 IMPORT_FILE_INVALID + PROJECT_CODE_MISMATCH), like the backend's precheck. Old-format files have
 * no C4: the typed code wins.
 */
function precheckUnified(ctx: HandlerContext, bytes: Uint8Array, input: CommitImport): void {
  const read = parseUnified(bytes, {
    reportDate: ctx.today(),
    expectedProjectCode: input.projectCode,
    expectedLogType: input.logType,
  });
  if (read.rejection === null) return;
  const { code, message } = read.rejection;
  throw new MockProblem('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code }]);
}

/** POST /imports/{uploadId}/commit. A refused or rejected file leaves nothing behind, a project created for it included. */
export async function commitImport(
  ctx: HandlerContext,
  user: StoredUser,
  uploadId: string,
  input: CommitImport,
): Promise<SyncOutcome> {
  const upload = await loadImportUpload(ctx, uploadId);
  if (upload.format === 'LEGACY' && !can(user, 'legacy:import'))
    throw refusal('FORBIDDEN', 'NOT_PERMITTED', 'Missing permission legacy:import.');
  if (isPlaceholderProjectCode(input.projectCode))
    throw refusal(
      'PROJECT_CODE_PLACEHOLDER',
      'PROJECT_CODE_PLACEHOLDER',
      `The Project Code "${input.projectCode}" is the template placeholder. Enter the project's real code in the file.`,
    );
  if (upload.format === 'LEGACY') legacyLogTypeOf(input.logType);
  if (upload.format === 'UNIFIED') precheckUnified(ctx, upload.bytes, input);
  const target = await resolveProject(ctx, user, input);
  // An archived project is read-only: refused before anything is stored (no file, no run).
  refuseArchived(target.project);
  let outcome: SyncOutcome;
  try {
    outcome = await importIntoProject(ctx, user, upload, input, target);
  } catch (error) {
    if (target.created) await forgetProject(ctx, target.project);
    throw error;
  }
  if (outcome.rejection !== null) {
    if (target.created) await forgetProject(ctx, target.project);
    return outcome;
  }
  await dropImportUpload(ctx, uploadId);
  if (target.created && input.projectName !== undefined)
    await keepTypedName(ctx, target.project, input);
  return outcome;
}

/** The file's own project name (cell C3) is applied by the sync; the name the user typed wins. */
async function keepTypedName(ctx: HandlerContext, project: StoredProject, input: CommitImport) {
  const current = (await ctx.db.projects()).find((p) => p.id === project.id);
  if (current !== undefined && input.projectName !== undefined)
    await ctx.db.saveProject({ ...current, name: input.projectName });
}
