import type {
  ReviewCounts,
  ReviewDecisionRequest,
  ReviewDecisionResult,
  ReviewRow,
  ReviewRowListQuery,
  ReviewRowPage,
} from '@innovo/contracts';
import { canSee, userRef } from '../auth';
import type { HandlerContext } from '../context';
import {
  fileStatusOf,
  loadProjectFiles,
  reviewMatters,
  runOf,
  type ProjectFiles,
} from '../model/files';
import { paginate } from '../model/filters';
import { toReviewRow } from '../model/review';
import { notFound } from '../problem';
import type { StoredFile, StoredReviewRow, StoredUser } from '../stored';
import { reapplyFile } from './file-actions';

/** Rows to review (D33): the list across files and the admin's accept / reject decisions. */

interface Found {
  readonly pf: ProjectFiles;
  readonly file: StoredFile;
  readonly stored: StoredReviewRow;
}

async function visibleFiles(ctx: HandlerContext, user: StoredUser): Promise<ProjectFiles[]> {
  const projects = (await ctx.db.projects()).filter((p) => canSee(user, p));
  return Promise.all(projects.map((p) => loadProjectFiles(ctx.db, p)));
}

function foundRows(all: readonly ProjectFiles[], query: ReviewRowListQuery): Found[] {
  const out: Found[] = [];
  for (const pf of all) {
    if (query.projectId !== undefined && pf.project.id !== query.projectId) continue;
    for (const file of pf.files) {
      if (query.fileId !== undefined && file.id !== query.fileId) continue;
      if (query.logType !== undefined && file.logType !== query.logType) continue;
      // Across all files only rows that still matter count; one file's own list shows its history too.
      if (query.fileId === undefined && !reviewMatters(fileStatusOf(file, runOf(pf, file))))
        continue;
      for (const stored of pf.reviewRows.filter((r) => r.fileId === file.id))
        out.push({ pf, file, stored });
    }
  }
  return out;
}

export const countsOfRows = (rows: readonly ReviewRow[]): ReviewCounts => ({
  pending: rows.filter((r) => r.decision === 'PENDING').length,
  accepted: rows.filter((r) => r.decision === 'ACCEPTED').length,
  rejected: rows.filter((r) => r.decision === 'REJECTED').length,
});

/** GET /files/{fileId}/review-rows and GET /review-rows. */
export async function listReviewRows(
  ctx: HandlerContext,
  user: StoredUser,
  query: ReviewRowListQuery,
): Promise<ReviewRowPage> {
  const all = await visibleFiles(ctx, user);
  if (query.fileId !== undefined && !all.some((pf) => pf.files.some((f) => f.id === query.fileId)))
    throw notFound(`File "${query.fileId}"`);
  const rows = foundRows(all, query)
    .map((f) => toReviewRow(f.pf.project, f.stored))
    .sort((a, b) => a.project.code.localeCompare(b.project.code) || a.rowNumber - b.rowNumber);
  const wanted = query.decision ?? [];
  const shown = wanted.length === 0 ? rows : rows.filter((r) => wanted.includes(r.decision));
  return { ...paginate(shown, query.page, query.pageSize), counts: countsOfRows(rows) };
}

/** Pending rows over every visible project (the badge on Import). */
export async function pendingReviewCount(ctx: HandlerContext, user: StoredUser): Promise<number> {
  const rows = foundRows(await visibleFiles(ctx, user), {});
  return rows.filter((f) => f.stored.decision === 'PENDING').length;
}

/** The rows a request names: its ids, or every pending row of its file. */
function chosenRows(all: readonly ProjectFiles[], req: ReviewDecisionRequest): Found[] {
  const everything = foundRows(all, req.fileId === undefined ? {} : { fileId: req.fileId });
  if (req.ids === undefined) return everything.filter((f) => f.stored.decision === 'PENDING');
  return req.ids.map((id) => {
    const hit = everything.find((f) => f.stored.id === id);
    if (hit === undefined) throw notFound(`Review row "${id}"`);
    return hit;
  });
}

/** POST /review-rows/decisions: ids, or every pending row of one file. Files that are In use are read again at once. */
export async function decideRows(
  ctx: HandlerContext,
  user: StoredUser,
  req: ReviewDecisionRequest,
): Promise<ReviewDecisionResult> {
  const all = await visibleFiles(ctx, user);
  if (req.fileId !== undefined && !all.some((pf) => pf.files.some((f) => f.id === req.fileId)))
    throw notFound(`File "${req.fileId}"`);
  const changing = chosenRows(all, req).filter((f) => f.stored.decision !== req.decision);
  const nowIso = ctx.nowIso();
  const touched = new Map<string, Found>();
  for (const f of changing) {
    const rows = await ctx.db.all(f.pf.project.id, 'reviewRows');
    await ctx.db.save(
      f.pf.project.id,
      'reviewRows',
      rows.map((r) =>
        r.id === f.stored.id
          ? { ...r, decision: req.decision, decidedBy: userRef(user), decidedAt: nowIso }
          : r,
      ),
    );
    touched.set(f.file.id, f);
  }
  for (const f of touched.values()) {
    const pf = await loadProjectFiles(ctx.db, f.pf.project);
    await reapplyFile(ctx, { pf, file: f.file });
  }
  return { updated: changing.length };
}
