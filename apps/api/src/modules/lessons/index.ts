/**
 * Public API of `lessons`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * `LessonsProjectPurge`: lessons' part of the admin project delete (`project-admin`): clears the hidden project link only.
 */
export { LessonsModule } from './lessons.module';
export { LessonsProjectPurge } from './application/project-purge';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { LESSONS_PROBLEMS } from './http/lessons-problems';
