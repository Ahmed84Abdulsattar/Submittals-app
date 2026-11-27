import { can, canSee } from '../auth';
import { forbidden, notFound } from '../problem';
import type { StoredProject, StoredUser } from '../stored';
import type { ParsedFile } from './parsed-file';

/**
 * A user reaches a project found by its Project Code (C4) only if they could open it otherwise: a project they cannot
 * see answers 404, exactly as if it did not exist (PENDING projects stay hidden). An unknown code creates a PENDING
 * project, which only an admin may do (`projects:approve`), dry runs included.
 */
export function checkUploadAccess(
  user: StoredUser | undefined,
  project: StoredProject | null,
  parsed: ParsedFile,
): void {
  if (user === undefined) return;
  if (project !== null) {
    if (!canSee(user, project)) throw notFound(`Project "${project.code}"`);
    return;
  }
  if (parsed.rejection === null && !can(user, 'projects:approve')) {
    throw forbidden('Only an admin can add a project by uploading its first log.');
  }
}
