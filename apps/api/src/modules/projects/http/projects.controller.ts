import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseFilters,
} from '@nestjs/common';
import {
  CreateProjectSchema,
  logTypeQueryFromParams,
  UpdateProjectSchema,
  ProjectMembersSchema,
  type CreateProject as CreateProjectBody,
  type UpdateProject as UpdateProjectBody,
  type LogTypeQuery,
  type ProjectAdminList,
  type Project,
  type ProjectList,
  type ProjectMembers,
  type ReferenceLists,
} from '@innovo/contracts';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import {
  ApproveProject,
  CreateProject,
  GetProject,
  GetReferenceLists,
  ListAdminProjects,
  ListProjects,
  ReplaceProjectMembers,
  UpdateProject,
} from '../application';
import { ProjectsErrorFilter } from './projects-error.filter';

const logTypeQuery = new ZodQuery<LogTypeQuery>(logTypeQueryFromParams);

/** Project list, portfolio list, one project, approval, members and reference lists. Thin: validate, call, map. */
@Controller()
@UseFilters(ProjectsErrorFilter)
export class ProjectsController {
  constructor(
    @Inject(ListProjects) private readonly listProjects: ListProjects,
    @Inject(GetProject) private readonly getProject: GetProject,
    @Inject(GetReferenceLists) private readonly getReferenceLists: GetReferenceLists,
    @Inject(CreateProject) private readonly createProject: CreateProject,
    @Inject(ApproveProject) private readonly approveProject: ApproveProject,
    @Inject(ReplaceProjectMembers) private readonly replaceMembers: ReplaceProjectMembers,
    @Inject(ListAdminProjects) private readonly listAdmin: ListAdminProjects,
    @Inject(UpdateProject) private readonly updateProject: UpdateProject,
  ) {}

  @RequirePermission('projects:create')
  @Post('projects')
  create(
    @Auth() auth: RequestAuth,
    @Body(new ZodBody(CreateProjectSchema)) body: CreateProjectBody,
  ): Promise<Project> {
    return this.createProject.execute(body, auth.user.id);
  }

  @RequirePermission('projects:read')
  @Get('projects')
  list(@Auth() auth: RequestAuth, @Query(logTypeQuery) query: LogTypeQuery): Promise<ProjectList> {
    return this.listProjects.execute(auth.user, 'visible', query.logType);
  }

  @RequirePermission('projects:approve')
  @Get('admin/projects')
  admin(): Promise<ProjectAdminList> {
    return this.listAdmin.execute();
  }

  @RequirePermission('projects:approve')
  @Patch('projects/:projectId')
  update(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(UpdateProjectSchema)) body: UpdateProjectBody,
  ): Promise<Project> {
    return this.updateProject.execute(projectId, body, auth.user.id);
  }

  @RequirePermission('projects:read')
  @Get('portfolio/projects')
  portfolio(@Auth() auth: RequestAuth, @Query(logTypeQuery) query: LogTypeQuery): Promise<ProjectList> {
    return this.listProjects.execute(auth.user, 'portfolio', query.logType);
  }

  @RequirePermission('projects:read')
  @Get('projects/:projectId')
  get(@Param('projectId') projectId: string): Promise<Project> {
    return this.getProject.execute(projectId);
  }

  @RequirePermission('projects:approve')
  @Post('projects/:projectId/approve')
  @HttpCode(200)
  approve(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(ProjectMembersSchema)) body: ProjectMembers,
  ): Promise<Project> {
    return this.approveProject.execute(projectId, body, auth.user.id);
  }

  @RequirePermission('projects:approve')
  @Put('projects/:projectId/members')
  members(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(ProjectMembersSchema)) body: ProjectMembers,
  ): Promise<Project> {
    return this.replaceMembers.execute(projectId, body, auth.user.id);
  }

  @RequirePermission('submittals:read')
  @Get('projects/:projectId/reference-lists')
  referenceLists(@Param('projectId') projectId: string): Promise<ReferenceLists> {
    return this.getReferenceLists.execute(projectId);
  }
}
