import type { LogType, SyncRun } from '@innovo/contracts';
import { requirePermission } from '../auth';
import type { HandlerContext } from '../context';
import { loadProjectData, type ProjectData } from '../model/project-data';
import { promote } from '../model/review';
import { MockProblem, conflict, notFound } from '../problem';
import type { StoredFile, StoredProject, StoredReviewRow, StoredUser } from '../stored';
import { legacyRows, parseLegacy } from './legacy';
import { parseUnified } from './parse';
import { saveRun } from './persist';
import { planFile } from './plan-file';
import { commitRun, liveLegacy, syncUnifiedFile, unifiedRows } from './service';

const APPLIED: readonly SyncRun['status'][] = ['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'];

/** POST /projects/{id}/sync: re-reads the project's active unified file(s). The last run is returned. */
export async function triggerSync(
  ctx: HandlerContext,
  project: StoredProject,
  logType: LogType | undefined,
): Promise<SyncRun> {
  const runs = await ctx.db.all(project.id, 'runs');
  if (runs.some((r) => r.status === 'RUNNING')) {
    throw new MockProblem('SYNC_IN_PROGRESS', 'A sync of this project is already running.');
  }
  const files = (await ctx.db.all(project.id, 'files')).filter(
    (f) =>
      f.source === 'UNIFIED' &&
      f.status === 'ACTIVE' &&
      (logType === undefined || f.logType === logType),
  );
  if (files.length === 0) throw conflict('The project has no active source file to sync.');
  let last: SyncRun | null = null;
  for (const file of files) {
    const bytes = await ctx.db.blob(`file:${file.id}`);
    if (bytes === null) throw conflict(`The source file ${file.fileName} is no longer available.`);
    const outcome = await syncUnifiedFile(ctx, {
      projectId: project.id,
      fileName: file.fileName,
      bytes,
      logType: file.logType,
      dryRun: false,
      trigger: 'MANUAL',
      origin: file.origin,
      forceRun: true,
    });
    last = outcome.run;
  }
  if (last === null) throw conflict('Nothing to sync.');
  return last;
}

async function heldRun(ctx: HandlerContext, project: StoredProject, runId: string) {
  const run = (await ctx.db.all(project.id, 'runs')).find((r) => r.id === runId);
  if (run === undefined) throw notFound(`Sync run "${runId}"`);
  return run;
}

/** Deciding a held legacy run needs `legacy:import`; the switch to the unified file also needs `legacy:switch`. */
function requireDecisionPermission(user: StoredUser, run: SyncRun): void {
  if (run.source === 'LEGACY') requirePermission(user, 'legacy:import');
  if (run.holds.some((h) => h.code === 'LEGACY_SWITCH')) requirePermission(user, 'legacy:switch');
}

/** Reads the held file again and diffs it against the rows it replaces. */
function replan(
  ctx: HandlerContext,
  a: {
    project: StoredProject;
    run: SyncRun;
    file: StoredFile;
    bytes: Uint8Array;
    data: ProjectData;
    prior: readonly StoredReviewRow[];
  },
) {
  const { project, run, file, bytes, data, prior } = a;
  const legacy = run.source === 'LEGACY';
  const parsed = legacy
    ? parseLegacy(bytes, file.profileId ?? '', file.id)
    : promote(
        parseUnified(bytes, {
          reportDate: ctx.today(),
          expectedProjectCode: project.code,
          expectedLogType: run.logType,
        }),
        prior,
      );
  const existing = legacy
    ? legacyRows(data.rows, parsed.logType, file.replacesFileId ?? null)
    : unifiedRows(data.rows, parsed.logType);
  return {
    parsed,
    plan: planFile(parsed, existing, legacy ? 0 : liveLegacy(data.rows, parsed.logType)),
  };
}

/** POST .../sync-runs/{runId}/confirm: applies a held run. Idempotent. LEGACY_SWITCH needs `legacy:switch`. */
export async function confirmRun(
  ctx: HandlerContext,
  user: StoredUser,
  project: StoredProject,
  runId: string,
): Promise<SyncRun> {
  const run = await heldRun(ctx, project, runId);
  if (APPLIED.includes(run.status)) return run;
  if (run.status !== 'NEEDS_CONFIRMATION')
    throw conflict(`The run is ${run.status} and cannot be confirmed.`);
  requireDecisionPermission(user, run);
  const switching = run.holds.some((h) => h.code === 'LEGACY_SWITCH');
  const data = await loadProjectData(ctx.db, project);
  const file = data.files.find((f) => f.id === run.fileId);
  const bytes = await ctx.db.blob(`file:${run.fileId}`);
  if (file === undefined || bytes === null) throw conflict('The held file is no longer available.');
  const prior = await ctx.db.all(project.id, 'reviewRows');
  const { parsed, plan } = replan(ctx, { project, run, file, bytes, data, prior });
  return commitRun(ctx, {
    data,
    parsed,
    plan,
    bytes,
    fileName: file.fileName,
    runId: run.id,
    fileId: file.id,
    trigger: run.trigger,
    origin: file.origin,
    createdProject: run.createdProject,
    retireLegacy: switching,
    replacesFileId: file.replacesFileId ?? null,
  });
}

/** POST .../sync-runs/{runId}/reject: discards a held run; the last good data stays live. Idempotent. */
export async function rejectRun(
  ctx: HandlerContext,
  user: StoredUser,
  project: StoredProject,
  runId: string,
): Promise<SyncRun> {
  const run = await heldRun(ctx, project, runId);
  if (run.status === 'DISCARDED') return run;
  if (run.status !== 'NEEDS_CONFIRMATION')
    throw conflict(`The run is ${run.status} and cannot be rejected.`);
  requireDecisionPermission(user, run);
  const discarded: SyncRun = { ...run, status: 'DISCARDED', finishedAt: ctx.nowIso() };
  const file = (await ctx.db.all(project.id, 'files')).find((f) => f.id === run.fileId);
  const files: StoredFile[] = file === undefined ? [] : [{ ...file, status: 'REJECTED' }];
  await saveRun(ctx.db, project.id, { files, run: discarded });
  return discarded;
}
