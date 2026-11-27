import type { FileAction, FileActionPreview, LogType } from '@innovo/contracts';
import { canSee } from '../auth';
import type { HandlerContext } from '../context';
import { fileStatusOf, loadProjectFiles, runOf, type ProjectFiles } from '../model/files';
import { notFound } from '../problem';
import type { StoredFile, StoredUser } from '../stored';
import { archivedMessage } from './archived';

/** What the file actions share: the file in its project, "not possible" answers and plain-English fragments. */

const LOG_LABEL: Readonly<Record<LogType, string>> = {
  SD: 'Shop Drawings',
  MS: 'Material',
  AB: 'As Built',
};

export interface FileTarget {
  readonly pf: ProjectFiles;
  readonly file: StoredFile;
}

/** The file in any project the caller may see; 404 otherwise. */
export async function findFile(
  ctx: HandlerContext,
  user: StoredUser,
  fileId: string,
): Promise<FileTarget> {
  for (const project of (await ctx.db.projects()).filter((p) => canSee(user, p))) {
    const pf = await loadProjectFiles(ctx.db, project);
    const file = pf.files.find((f) => f.id === fileId);
    if (file !== undefined) return { pf, file };
  }
  throw notFound(`File "${fileId}"`);
}

export type Plan<T> = { readonly reason: string } | { readonly ok: T };

/** Undo and use again never remove comments, corrections or attachments. */
export const NO_DEPENDENTS = {
  commentsAffected: 0,
  correctionsAffected: 0,
  attachmentsAffected: 0,
} as const;

export const nothing = (action: FileAction, reason: string): FileActionPreview => ({
  action,
  allowed: false,
  reason,
  consequence: 'Nothing will change.',
  willUse: null,
  logBecomesEmpty: false,
  submittalsAffected: 0,
  ...NO_DEPENDENTS,
  permanent: false,
});

export const toWillUse = (f: StoredFile | null): FileActionPreview['willUse'] =>
  f === null ? null : { id: f.id, fileName: f.fileName };

export const statusOfTarget = (t: FileTarget) => fileStatusOf(t.file, runOf(t.pf, t.file));
export const archived = (t: FileTarget): string | null =>
  t.pf.project.status === 'ARCHIVED' ? archivedMessage(t.pf.project.code) : null;

export const emptyLog = (t: FileTarget): string =>
  `Project ${t.pf.project.code} will have no ${LOG_LABEL[t.file.logType]} submittals until you upload a file.`;
