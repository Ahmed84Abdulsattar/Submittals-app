/**
 * What deleting a project removes for good (admin delete, previewed first). Each figure counts rows that belong to
 * the project; `monthSnapshots` counts every closed version; `members` the memberships that end. Audit rows are never
 * part of it: they are kept, and so are issues and lessons learned (company-wide, D46: the FK clears their link).
 */
export interface ProjectDeletionCounts {
  readonly files: number;
  readonly submittals: number;
  readonly comments: number;
  readonly corrections: number;
  readonly attachments: number;
  readonly reviewRows: number;
  readonly members: number;
  readonly monthSnapshots: number;
}

export interface DeletedProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** The `after` of the `project.deleted` audit entry: enough to know later what was removed, and when. */
export function deletionRecord(project: DeletedProject, counts: ProjectDeletionCounts, at: Date): Record<string, unknown> {
  return { code: project.code, name: project.name, at: at.toISOString(), counts };
}
