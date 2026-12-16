import type { StoredIssue } from './ports';

/**
 * Public read port of `issues` (exported from index.ts): the issues that name a project, for its month-end report
 * (ADR-0017 A1, ADR-0010 A4). Issues stay company-wide; this is only a selection.
 */
export abstract class ProjectIssues {
  abstract namingProject(projectId: string): Promise<readonly StoredIssue[]>;
}
