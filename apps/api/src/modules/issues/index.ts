/**
 * Public API of `issues`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * Status rules (D57) live in @innovo/domain (issue-status.ts); close / reopen go through PATCH /issues/{issueId}.
 * `IssuesProjectPurge`: issues' part of the admin project delete (`project-admin`): clears the hidden project link only.
 */
export { IssuesModule } from './issues.module';
export { IssuesProjectPurge } from './application/project-purge';
