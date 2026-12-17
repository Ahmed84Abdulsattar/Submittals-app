import type { SyncRun } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { parseWarnings, previewCounts } from './apply';
import { envOf, type CommitArgs } from './commit-args';
import { storedReviewRows } from '../model/review';
import { saveRun } from './persist';
import { hashBytes, makeFile, makeRun, skippedRowsOf } from './records';

/** The file of a report-only run: PENDING while it waits for a decision, REJECTED for a dry run. */
const heldFile = (a: CommitArgs, held: boolean, nowIso: string) =>
  makeFile(a.parsed, {
    id: a.fileId,
    projectId: a.data.project.id,
    fileName: a.fileName,
    hash: hashBytes(a.bytes),
    origin: a.origin,
    status: held ? 'PENDING' : 'REJECTED',
    runId: a.runId,
    nowIso,
    uploadedBy: a.uploadedBy ?? null,
  });

const heldReviewRows = async (ctx: HandlerContext, a: CommitArgs, fileId: string) =>
  storedReviewRows(a.parsed, fileId, await ctx.db.all(a.data.project.id, 'reviewRows'));

/** A run that waits for a user decision, or a dry run: reported, nothing applied. */
export async function reportOnly(
  ctx: HandlerContext,
  dryRun: boolean,
  a: CommitArgs,
  status: SyncRun['status'],
): Promise<SyncRun> {
  const nowIso = ctx.nowIso();
  const env = envOf(ctx, a, nowIso);
  const held = status === 'NEEDS_CONFIRMATION';
  const file = heldFile(a, held, nowIso);
  const run = makeRun(a.parsed, {
    id: a.runId,
    trigger: a.trigger,
    file,
    dryRun,
    status,
    counts: previewCounts({
      env,
      parsed: a.parsed,
      plan: a.plan,
      rows: a.data.rows,
      corrections: [],
      retireLegacy: false,
    }),
    holds: a.plan.holds,
    createdProject: a.createdProject,
    nowIso,
  });
  if (a.createdProject && dryRun) return run;
  if (held) await ctx.db.putBlob(`file:${file.id}`, a.bytes);
  await saveRun(ctx.db, a.data.project.id, {
    project: a.createdProject ? a.data.project : undefined,
    files: held ? [file] : [],
    run,
    skipped: skippedRowsOf(a.parsed, run.id, file.id),
    reviewRows: held ? await heldReviewRows(ctx, a, file.id) : undefined,
    warnings: parseWarnings(a.parsed, env),
  });
  return run;
}
