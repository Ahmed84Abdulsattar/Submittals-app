import {
  CreateProjectSchema,
  ProjectMembersSchema,
  UpdateProjectSchema,
  logTypeQueryFromParams,
  mappingQueryFromParams,
} from '@innovo/contracts';
import { DEFAULT_REJECTION_TARGET, NEW_PROJECT_REVIEW_DAYS, sameProjectCode } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { adminProjects } from '../model/admin-projects';
import { deleteProject, projectDeletePreview } from '../model/project-delete';
import { filterOptionsOf, mappingProfiles, savedLegacyProfile } from '../model/project-lists';
import { loadProjectData, referenceListsOf } from '../model/project-data';
import { toProject, toProjectSummary } from '../model/projects';
import { viewRows } from '../model/rows';
import { MockProblem, conflict, fieldProblems, notFound } from '../problem';
import { EMPTY_LISTS } from '../sync/records';
import type { StoredProject } from '../stored';

/** Project list rows with the figures of the `?logType=` log (SD when absent, D40). */
async function summaries(
  ctx: HandlerContext,
  request: Request,
  projects: readonly StoredProject[],
) {
  const query = logTypeQueryFromParams(new URL(request.url).searchParams);
  if (!query.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
  const items = await Promise.all(
    projects.map(async (project) => {
      const data = await loadProjectData(ctx.db, project);
      const runs = await ctx.db.all(project.id, 'runs');
      return toProjectSummary(data, runs, ctx.today(), query.data.logType);
    }),
  );
  return items.sort((a, b) => a.code.localeCompare(b.code));
}

/** Members must be known users; an unknown id is a 400 on `userIds`. */
async function checkUsers(ctx: HandlerContext, userIds: readonly string[]): Promise<void> {
  const known = new Set((await ctx.db.users()).map((u) => u.id));
  const unknown = userIds.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new MockProblem('VALIDATION_FAILED', undefined, [
      { path: 'userIds', message: `Unknown users: ${unknown.join(', ')}` },
    ]);
  }
}

async function updateMembers(
  ctx: HandlerContext,
  project: StoredProject,
  userIds: readonly string[],
  activate: boolean,
) {
  await checkUsers(ctx, userIds);
  const next: StoredProject = {
    ...project,
    memberIds: [...new Set(userIds)],
    status: activate ? 'ACTIVE' : project.status,
  };
  await ctx.db.saveProject(next);
  return HttpResponse.json(toProject(await loadProjectData(ctx.db, next), ctx.today()));
}

/** POST /projects (admin): an ACTIVE project made by hand; its id is the code's slug, like a project made by an upload. */
const postProjects = (ctx: HandlerContext) =>
  http.post('*/api/projects', ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'projects:create');
      const input = await readBody(request, CreateProjectSchema);
      const projects = await ctx.db.projects();
      if (projects.some((p) => sameProjectCode(p.code, input.code)))
        throw new MockProblem(
          'PROJECT_CODE_TAKEN',
          `Project code "${input.code}" is already in use.`,
        );
      const project: StoredProject = {
        id: input.code.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        code: input.code,
        name: input.name,
        client: null,
        consultant: null,
        mainContractor: null,
        status: 'ACTIVE',
        memberIds: [],
        reviewDaysRev0: input.reviewDaysRev0 ?? NEW_PROJECT_REVIEW_DAYS,
        reviewDaysResubmission: input.reviewDaysResubmission ?? NEW_PROJECT_REVIEW_DAYS,
        rejectionTarget: input.rejectionTarget ?? DEFAULT_REJECTION_TARGET,
        lastSyncedAt: null,
        lists: EMPTY_LISTS,
      };
      await ctx.db.saveProject(project);
      return created(toProject(await loadProjectData(ctx.db, project), ctx.today()));
    }),
  );

const getProjects = (ctx: HandlerContext) =>
  http.get('*/api/projects', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'projects:read');
      return HttpResponse.json({
        items: await summaries(
          ctx,
          request,
          (await ctx.db.projects()).filter((p) => canSee(user, p)),
        ),
      });
    }),
  );

const getPortfolioProjects = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/projects', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'projects:read');
      const visible = (await ctx.db.projects()).filter(
        (p) => p.status === 'ACTIVE' && canSee(user, p),
      );
      return HttpResponse.json({ items: await summaries(ctx, request, visible) });
    }),
  );

const getPortfolioFilterOptions = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/filter-options', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'submittals:read');
      const query = logTypeQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const visible = (await ctx.db.projects()).filter((p) => p.status === 'ACTIVE' && canSee(user, p));
      const views = [];
      for (const project of visible) views.push(...viewRows(await loadProjectData(ctx.db, project), ctx.today()));
      return HttpResponse.json(filterOptionsOf(views, query.data.logType));
    }),
  );

/** GET /admin/projects: every project with its files, rows to review and members (D34). */
const getAdminProjects = (ctx: HandlerContext) =>
  http.get('*/api/admin/projects', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'projects:approve');
      return HttpResponse.json({ items: await adminProjects(ctx, user) });
    }),
  );

/** PATCH /projects/{id}: name, review days, rejection target, Excel age, Active / Archived. PENDING only leaves through approve. */
const patchProject = (ctx: HandlerContext) =>
  http.patch('*/api/projects/:projectId', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:approve');
      const input = await readBody(request, UpdateProjectSchema);
      if (input.status !== undefined && project.status === 'PENDING')
        throw conflict('Approve a pending project to make it active.');
      const next: StoredProject = {
        ...project,
        name: input.name ?? project.name,
        reviewDaysRev0: input.reviewDaysRev0 ?? project.reviewDaysRev0,
        reviewDaysResubmission: input.reviewDaysResubmission ?? project.reviewDaysResubmission,
        rejectionTarget: input.rejectionTarget ?? project.rejectionTarget,
        excelAgeWarningDays: input.excelAgeWarningDays ?? project.excelAgeWarningDays,
        status: input.status ?? project.status,
      };
      await ctx.db.saveProject(next);
      return HttpResponse.json(toProject(await loadProjectData(ctx.db, next), ctx.today()));
    }),
  );

const getProjectsByProjectId = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:read');
      return HttpResponse.json(toProject(await loadProjectData(ctx.db, project), ctx.today()));
    }),
  );

const getProjectDeletePreview = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/delete/preview', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:delete');
      return HttpResponse.json(await projectDeletePreview(ctx, project));
    }),
  );

const deleteProjectRoute = (ctx: HandlerContext) =>
  http.delete('*/api/projects/:projectId', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:delete');
      await deleteProject(ctx, project);
      return new HttpResponse(null, { status: 204 });
    }),
  );

const postProjectsByProjectIdApprove = (ctx: HandlerContext) =>
  http.post('*/api/projects/:projectId/approve', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:approve');
      if (project.status !== 'PENDING') throw conflict('The project is already approved.');
      const body = ProjectMembersSchema.safeParse(await request.json().catch(() => ({})));
      if (!body.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(body.error));
      return updateMembers(ctx, project, body.data.userIds, true);
    }),
  );

const putProjectsByProjectIdMembers = (ctx: HandlerContext) =>
  http.put('*/api/projects/:projectId/members', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'projects:approve');
      const { userIds } = await readBody(request, ProjectMembersSchema);
      return updateMembers(ctx, project, userIds, false);
    }),
  );

const getProjectsByProjectIdReferenceLists = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/reference-lists', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      return HttpResponse.json(referenceListsOf(project));
    }),
  );

const getProjectsByProjectIdFilterOptions = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/filter-options', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = logTypeQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const data = await loadProjectData(ctx.db, project);
      return HttpResponse.json(filterOptionsOf(viewRows(data, ctx.today()), query.data.logType));
    }),
  );

const getMappingProfiles = (ctx: HandlerContext) =>
  http.get('*/api/mapping-profiles', ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'mapping:read');
      const query = mappingQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const project =
        query.data.projectId === undefined
          ? null
          : ((await ctx.db.projects()).find((p) => p.id === query.data.projectId) ?? null);
      if (query.data.projectId !== undefined && project === null)
        throw notFound(`Project "${query.data.projectId}"`);
      const items = mappingProfiles(query.data, project?.code ?? null);
      if (project !== null && query.data.kind !== 'UNIFIED') {
        const savedMappings = (await ctx.db.all(project.id, 'legacyMappings')).filter(
          (m) => query.data.logType === undefined || m.logType === query.data.logType,
        );
        items.push(...savedMappings.map((m) => savedLegacyProfile(project.code, m)));
      }
      return HttpResponse.json({ items });
    }),
  );

export function projectHandlers(ctx: HandlerContext) {
  return [
    getProjects(ctx),
    postProjects(ctx),
    getPortfolioProjects(ctx),
    getPortfolioFilterOptions(ctx),
    getAdminProjects(ctx),
    getProjectsByProjectId(ctx),
    patchProject(ctx),
    getProjectDeletePreview(ctx),
    deleteProjectRoute(ctx),
    postProjectsByProjectIdApprove(ctx),
    putProjectsByProjectIdMembers(ctx),
    getProjectsByProjectIdReferenceLists(ctx),
    getProjectsByProjectIdFilterOptions(ctx),
    getMappingProfiles(ctx),
  ];
}
