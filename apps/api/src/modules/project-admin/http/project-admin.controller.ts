import { Controller, Delete, Get, HttpCode, Inject, Param, UseFilters } from '@nestjs/common';
import type { ProjectDeletePreview } from '@innovo/contracts';
import { Auth, RequirePermission, type RequestAuth } from '../../../common';
import { DeleteProject, PreviewProjectDeletion } from '../application/delete-project';
import { ProjectAdminErrorFilter } from './project-admin-error.filter';

/** Admin project delete: preview the counts, then delete. Thin: call, map. */
@Controller()
@UseFilters(ProjectAdminErrorFilter)
export class ProjectAdminController {
  constructor(
    @Inject(PreviewProjectDeletion) private readonly preview: PreviewProjectDeletion,
    @Inject(DeleteProject) private readonly deleteProject: DeleteProject,
  ) {}

  @RequirePermission('projects:delete')
  @Get('projects/:projectId/delete/preview')
  deletePreview(@Param('projectId') projectId: string): Promise<ProjectDeletePreview> {
    return this.preview.execute(projectId);
  }

  @RequirePermission('projects:delete')
  @Delete('projects/:projectId')
  @HttpCode(204)
  remove(@Auth() auth: RequestAuth, @Param('projectId') projectId: string): Promise<void> {
    return this.deleteProject.execute(projectId, auth.user.id);
  }
}
