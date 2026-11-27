import type { AnalysedProject, AnalysisBlockedReason, LogType } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { loadProjectData } from '../model/project-data';
import { archivedMessage } from './archived';
import { hasSwitched } from './legacy';

/** Same words as the 409 of the commit (backend LegacyUploadRefusedError). */
const SWITCHED =
  'This project has switched to the unified file for this log; legacy uploads are closed';

/**
 * Why the commit would be refused for the project's state, told by the analysis before Import (same as the backend's
 * AnalyseUpload): an ARCHIVED project, or an old-format file for a project + log that switched to the unified file.
 */
export async function blockedReasonOf(
  ctx: HandlerContext,
  project: AnalysedProject,
  format: 'UNIFIED' | 'LEGACY',
  logType: LogType,
): Promise<AnalysisBlockedReason | undefined> {
  if (project.projectId === null) return undefined;
  const stored = (await ctx.db.projects()).find((p) => p.id === project.projectId);
  if (stored === undefined) return undefined;
  if (stored.status === 'ARCHIVED')
    return { code: 'PROJECT_ARCHIVED', message: archivedMessage(stored.code) };
  if (format === 'LEGACY' && hasSwitched((await loadProjectData(ctx.db, stored)).rows, logType)) {
    return { code: 'LEGACY_UPLOAD_REFUSED', message: SWITCHED };
  }
  return undefined;
}

/** The analysis fields that follow from the block: canCommit false and the reason, or the caller's own answer. */
export const blockFields = (blocked: AnalysisBlockedReason | undefined, canCommit: boolean) =>
  blocked === undefined ? { canCommit } : { canCommit: false, blockedReason: blocked };
