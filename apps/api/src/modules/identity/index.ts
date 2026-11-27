/**
 * Public API of `identity`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * `ProjectMemberships`: who is a member of which project (identity owns the assignment; `projects` uses it).
 */
export { IdentityModule } from './identity.module';
export { ProjectMemberships } from './application/project-memberships';
export { UserDirectory, type DirectoryUser } from './application/user-directory';
