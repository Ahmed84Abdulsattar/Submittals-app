import type { ProjectDeletePreview } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { MockProblem } from '../problem';
import { PROJECT_IMAGE_SIZES, imageBlobKey } from './project-image';
import { COLLECTIONS, type CollectionName, type StoredProject } from '../stored';

/**
 * Delete of a whole project (admin, `projects:delete`): every collection of the project, the bytes kept next to them
 * (files, attachments, legacy uploads, undo snapshots, the project photo) and the project itself go for good. The user accounts
 * and the company-wide issues and lessons learned (D46) stay.
 */

const NAMES = Object.keys(COLLECTIONS) as CollectionName[];

export async function projectDeletePreview(
  ctx: HandlerContext,
  project: StoredProject,
): Promise<ProjectDeletePreview> {
  const count = async (name: CollectionName): Promise<number> =>
    (await ctx.db.all(project.id, name)).length;
  return {
    files: await count('files'),
    submittals: await count('rows'),
    comments: await count('comments'),
    corrections: await count('corrections'),
    attachments: await count('attachments'),
    reviewRows: await count('reviewRows'),
    members: project.memberIds.length,
    monthSnapshots: await count('snapshots'),
  };
}

/** Keys of the bytes the project's records point at. */
async function blobKeys(ctx: HandlerContext, projectId: string): Promise<string[]> {
  const files = await ctx.db.all(projectId, 'files');
  const attachments = await ctx.db.all(projectId, 'attachments');
  const uploads = await ctx.db.all(projectId, 'legacyUploads');
  const runs = await ctx.db.all(projectId, 'runs');
  return [
    ...files.map((f) => `file:${f.id}`),
    ...attachments.map((a) => `attachment:${a.id}`),
    ...uploads.map((u) => `legacy-upload:${u.id}`),
    ...runs.map((r) => `undo:${r.id}`),
    ...PROJECT_IMAGE_SIZES.map((size) => imageBlobKey(projectId, size)),
  ];
}

/** DELETE /projects/{projectId}. 409 PROJECT_BUSY while one of its syncs runs; nothing is removed then. */
export async function deleteProject(ctx: HandlerContext, project: StoredProject): Promise<void> {
  const runs = await ctx.db.all(project.id, 'runs');
  if (runs.some((r) => r.status === 'RUNNING'))
    throw new MockProblem(
      'PROJECT_BUSY',
      `A sync of project ${project.code} is running. Try again when it has finished.`,
    );
  for (const key of await blobKeys(ctx, project.id)) await ctx.db.deleteBlob(key);
  for (const name of NAMES) await ctx.db.forget(project.id, name);
  await ctx.db.saveProjects((await ctx.db.projects()).filter((p) => p.id !== project.id));
}
