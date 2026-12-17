import type { AnalysedProject, OlderThanInUse } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import type { ParsedFile } from './parsed-file';

/**
 * A manual upload saved in Excel before the file in use for the same project + log (same as the backend's
 * `olderThanInUse`): told by the analysis, never refused. Nothing is said when a last-saved time is not known; a file
 * without one is stored with the moment it was read, which is also the end of its run.
 */
export async function olderFields(
  ctx: HandlerContext,
  project: AnalysedProject,
  parsed: ParsedFile,
): Promise<{ olderThanInUse?: OlderThanInUse }> {
  const stored = (await ctx.db.projects()).find((p) => p.id === project.projectId);
  if (stored === undefined || parsed.fileLastSaved === null) return {};
  const files = await ctx.db.all(stored.id, 'files');
  const inUse = files.findLast(
    (f) => f.logType === parsed.logType && f.source === 'UNIFIED' && f.status === 'ACTIVE',
  );
  const saved = new Date(parsed.fileLastSaved);
  if (inUse === undefined || Number.isNaN(saved.getTime())) return {};
  const run = (await ctx.db.all(stored.id, 'runs')).find((r) => r.id === inUse.lastSyncRunId);
  if (run?.finishedAt === inUse.lastModified) return {};
  if (saved.getTime() >= new Date(inUse.lastModified).getTime()) return {};
  return {
    olderThanInUse: {
      fileSavedAt: saved.toISOString(),
      inUseSavedAt: inUse.lastModified,
      inUseFileName: inUse.fileName,
    },
  };
}
