/**
 * Public API of `project-admin`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * A leaf: nothing depends on it. It owns the admin project delete (HTTP only).
 */
export { ProjectAdminModule } from './project-admin.module';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { PROJECT_ADMIN_PROBLEMS } from './http/project-admin-problems';
