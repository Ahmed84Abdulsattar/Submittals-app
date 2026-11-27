/**
 * Pages owned by demo-13b: Sign in, Subcontractors, Issues, Lessons learned, Import, Files, Users, Projects.
 */
import type { PageDef } from '../../core/router';
import { filesPage } from './files';
import { importPage } from './import';
import { issuesPage } from './issues';
import { lessonsPage } from './lessons';
import { projectsPage } from './projects';
import { signinPage } from './signin';
import { subcontractorsPage } from './subcontractors';
import { usersPage } from './users';

export const PAGES_B: readonly PageDef[] = [
  subcontractorsPage,
  issuesPage,
  lessonsPage,
  importPage,
  filesPage,
  usersPage,
  projectsPage,
  signinPage,
];
