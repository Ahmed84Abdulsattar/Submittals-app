import type { FileStatus, FileSummary } from '@innovo/contracts';

/** A file in its project + log's version stack: 0 = current (in use, waiting, refused), 1 = history beneath it. */
export interface StackedFile {
  file: FileSummary;
  depth: 0 | 1;
  /** Last file of its stack (the connector ends here). */
  last: boolean;
}

export interface FileGroup {
  /** `projectId:logType`. */
  id: string;
  project: FileSummary['project'];
  logType: FileSummary['logType'];
  files: StackedFile[];
}

/** Replaced and undone files are history: they sit under the current file like earlier revisions. */
const HISTORY: ReadonlySet<FileStatus> = new Set(['REPLACED', 'UNDONE']);

export const isHistory = (file: FileSummary): boolean => HISTORY.has(file.status);

const groupId = (f: FileSummary) => `${f.project.id}:${f.logType}`;

function stack(files: readonly FileSummary[]): StackedFile[] {
  const ordered = [...files.filter((f) => !isHistory(f)), ...files.filter(isHistory)];
  return ordered.map((file, i) => ({ file, depth: isHistory(file) ? 1 : 0, last: i === ordered.length - 1 }));
}

/**
 * Files grouped by project and log (v4 §14.3 Files), in the order the API lists them (newest upload first): a group
 * appears where its newest file is, and inside it the current files come first, newest on top, then the replaced and
 * undone ones. The grouping is of the page the server returned; nothing is re-sorted across pages.
 */
export function groupFiles(files: readonly FileSummary[]): FileGroup[] {
  const groups = new Map<string, FileSummary[]>();
  for (const f of files) groups.set(groupId(f), [...(groups.get(groupId(f)) ?? []), f]);
  return [...groups.entries()].map(([id, members]) => {
    const first = members[0] as FileSummary;
    return { id, project: first.project, logType: first.logType, files: stack(members) };
  });
}
