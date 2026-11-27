import type { SourceFileRef, SyncRun } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import type { ProjectData } from '../model/project-data';
import type { ApplyEnv } from './apply';
import type { ParsedFile } from './parsed-file';
import type { SyncPlan } from './plan-file';

export interface CommitArgs {
  readonly data: ProjectData;
  readonly parsed: ParsedFile;
  readonly plan: SyncPlan;
  readonly bytes: Uint8Array;
  readonly fileName: string;
  readonly runId: string;
  readonly fileId: string;
  readonly trigger: SyncRun['trigger'];
  readonly origin: SourceFileRef['origin'];
  readonly createdProject: boolean;
  readonly retireLegacy: boolean;
  /** Legacy re-upload: the file this one replaces (its rows are removed, the file is superseded). */
  readonly replacesFileId?: string | null;
  /** Who uploaded the file; null for a SharePoint sync. */
  readonly uploadedBy?: { readonly id: string; readonly name: string } | null;
}

/** What applying a plan needs to know about the run it belongs to. */
export const envOf = (ctx: HandlerContext, args: CommitArgs, nowIso: string): ApplyEnv => ({
  projectId: args.data.project.id,
  fileId: args.fileId,
  runId: args.runId,
  nowIso,
  newId: ctx.newId,
});
