import type { LogType, ProjectAdminRow, ProjectLogFile } from '@innovo/contracts';
import { canSee } from '../auth';
import type { HandlerContext } from '../context';
import { fileStatusOf, loadProjectFiles, reviewMatters, runOf, summaryOf } from './files';
import { loadProjectData } from './project-data';
import { projectImageOf } from './project-image';
import { toProjectSummary } from './projects';
import type { StoredFile, StoredProject, StoredUser } from '../stored';

/** The admin Projects table (D34): every project, whatever its status, with the file each log reads. */

/** The file a log is read from: the newest In use file of that log (a unified file wins over a legacy one). */
function inUse(files: readonly StoredFile[], logType: LogType): StoredFile | null {
  const live = files.filter((f) => f.logType === logType && f.status === 'ACTIVE');
  const unified = live.filter((f) => f.source === 'UNIFIED');
  return (unified.length > 0 ? unified : live).at(-1) ?? null;
}

const refOf = (f: StoredFile | null): ProjectLogFile | null =>
  f === null
    ? null
    : {
        id: f.id,
        fileName: f.fileName,
        status: 'IN_USE',
        uploadedAt: f.uploadedAt ?? f.lastModified,
      };

async function rowOf(ctx: HandlerContext, project: StoredProject): Promise<ProjectAdminRow> {
  const [data, pf] = await Promise.all([
    loadProjectData(ctx.db, project),
    loadProjectFiles(ctx.db, project),
  ]);
  const latestRows = (logType: LogType) =>
    toProjectSummary(data, pf.runs, ctx.today(), logType).total;
  const mattering = new Set(
    pf.files.filter((f) => reviewMatters(fileStatusOf(f, runOf(pf, f)))).map((f) => f.id),
  );
  const pending = pf.reviewRows.filter(
    (r) => mattering.has(r.fileId) && r.decision === 'PENDING',
  ).length;
  const latest =
    pf.files
      .map((f) => summaryOf(pf, f).uploadedAt)
      .sort()
      .at(-1) ?? null;
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    status: project.status,
    files: {
      SD: refOf(inUse(pf.files, 'SD')),
      MS: refOf(inUse(pf.files, 'MS')),
      AB: refOf(inUse(pf.files, 'AB')),
    },
    submittals: { SD: latestRows('SD'), MS: latestRows('MS'), AB: latestRows('AB') },
    rowsToReview: pending,
    lastImportAt: latest,
    memberCount: project.memberIds.length,
    image: projectImageOf(project),
  };
}

/** GET /admin/projects. */
export async function adminProjects(
  ctx: HandlerContext,
  user: StoredUser,
): Promise<ProjectAdminRow[]> {
  const projects = (await ctx.db.projects()).filter((p) => canSee(user, p));
  const rows = await Promise.all(projects.map((p) => rowOf(ctx, p)));
  return rows.sort((a, b) => a.code.localeCompare(b.code));
}
