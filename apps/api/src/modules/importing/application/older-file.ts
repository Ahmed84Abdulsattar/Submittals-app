import type { OlderThanInUse } from '@innovo/contracts';
import type { ParsedFile } from './parse-file';
import type { FileRepository, ProjectRef, RunRepository, StoredFile } from './ports';

/**
 * A manual upload saved in Excel before the file in use for the same project + log: the summary says so and the person
 * chooses. Never refused here. Current-template files only: an old-format log carries no last-saved time.
 */
export async function olderThanInUse(files: FileRepository, runs: RunRepository, project: ProjectRef | null, parsed: ParsedFile): Promise<OlderThanInUse | null> {
  if (project === null || parsed.source !== 'UNIFIED' || parsed.fileLastSaved === null) return null;
  const saved = new Date(parsed.fileLastSaved);
  const inUse = (await files.activeUnified(project.id, parsed.logType)).at(-1);
  if (inUse === undefined || Number.isNaN(saved.getTime()) || !(await savedTimeKnown(runs, inUse))) return null;
  if (saved.getTime() >= new Date(inUse.lastModifiedAt).getTime()) return null;
  return { fileSavedAt: saved.toISOString(), inUseSavedAt: inUse.lastModifiedAt, inUseFileName: inUse.fileName };
}

/** A file without a last-saved time of its own is stored with the moment it was read (`lastSavedOf`): that says nothing. */
async function savedTimeKnown(runs: RunRepository, file: StoredFile): Promise<boolean> {
  const run = file.lastSyncRunId === null ? null : await runs.findAny(file.lastSyncRunId);
  return run?.finishedAt !== file.lastModifiedAt;
}
