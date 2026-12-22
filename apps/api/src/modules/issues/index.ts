/**
 * Public API of `issues`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * Status rules (D57) live in @innovo/domain (issue-status.ts); close / reopen go through PATCH /issues/{issueId}.
 * `IssuesProjectPurge`: issues' part of the admin project delete (`project-admin`): clears the hidden project link only.
 * `ProjectIssues`: the issues that name a project, for its month-end report (`reporting`, ADR-0010 A4).
 */
export { IssuesModule } from './issues.module';
export { IssuesProjectPurge } from './application/project-purge';
export { ProjectIssues } from './application/project-issues';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { ISSUES_PROBLEMS } from './http/issues-problems';
