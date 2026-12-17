import {
  type CreateProject,
  FilterOptionsSchema,
  MappingProfileListSchema,
  ProjectAdminListSchema,
  ProjectDeletePreviewSchema,
  ProjectImageSchema,
  ProjectListSchema,
  ProjectSchema,
  ReferenceListsSchema,
  mappingQueryToParams,
  type FilterOptions,
  type LogType,
  type MappingProfileList,
  type MappingProfileQuery,
  type Project,
  type ProjectAdminList,
  type ProjectDeletePreview,
  type ProjectImage,
  type ProjectImageFocal,
  type ProjectImageSize,
  type ProjectList,
  type ProjectMembers,
  type ReferenceLists,
  type UpdateProject,
} from '@innovo/contracts';
import type { ProjectsApi } from '../api-client';
import { projectPath } from './http-base';
import { SessionHttp } from './session-http';

/** `?logType=` when given; the server answers SD figures when absent. */
const logTypeParams = (logType: LogType | undefined): URLSearchParams | undefined =>
  logType === undefined ? undefined : new URLSearchParams({ logType });

const imagePath = (projectId: string): string => `${projectPath(projectId)}/image`;

/** Projects, portfolio list, project administration and reference data. */
export abstract class ProjectsHttp extends SessionHttp implements ProjectsApi {
  listProjects(logType?: LogType): Promise<ProjectList> {
    return this.transport.json('GET', '/projects', ProjectListSchema, {
      params: logTypeParams(logType),
    });
  }

  listPortfolioProjects(logType?: LogType): Promise<ProjectList> {
    return this.transport.json('GET', '/portfolio/projects', ProjectListSchema, {
      params: logTypeParams(logType),
    });
  }

  getProject(projectId: string): Promise<Project> {
    return this.transport.json('GET', projectPath(projectId), ProjectSchema);
  }

  createProject(input: CreateProject): Promise<Project> {
    return this.transport.json('POST', '/projects', ProjectSchema, { json: input });
  }

  listAdminProjects(): Promise<ProjectAdminList> {
    return this.transport.json('GET', '/admin/projects', ProjectAdminListSchema);
  }

  updateProject(projectId: string, input: UpdateProject): Promise<Project> {
    return this.transport.json('PATCH', projectPath(projectId), ProjectSchema, { json: input });
  }

  approveProject(projectId: string, input: ProjectMembers): Promise<Project> {
    return this.transport.json('POST', `${projectPath(projectId)}/approve`, ProjectSchema, {
      json: input,
    });
  }

  setProjectMembers(projectId: string, input: ProjectMembers): Promise<Project> {
    return this.transport.json('PUT', `${projectPath(projectId)}/members`, ProjectSchema, {
      json: input,
    });
  }

  getProjectDeletePreview(projectId: string): Promise<ProjectDeletePreview> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/delete/preview`,
      ProjectDeletePreviewSchema,
    );
  }

  deleteProject(projectId: string): Promise<void> {
    return this.transport.empty('DELETE', projectPath(projectId));
  }

  uploadProjectImage(projectId: string, file: File): Promise<ProjectImage> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.transport.json('PUT', imagePath(projectId), ProjectImageSchema, { formData });
  }

  updateProjectImageFocal(projectId: string, focal: ProjectImageFocal): Promise<ProjectImage> {
    return this.transport.json('PATCH', imagePath(projectId), ProjectImageSchema, { json: focal });
  }

  deleteProjectImage(projectId: string): Promise<void> {
    return this.transport.empty('DELETE', imagePath(projectId));
  }

  getProjectImage(projectId: string, size: ProjectImageSize = 'banner'): Promise<Blob> {
    return this.transport.blob('GET', imagePath(projectId), {
      params: new URLSearchParams({ size }),
    });
  }

  getReferenceLists(projectId: string): Promise<ReferenceLists> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/reference-lists`,
      ReferenceListsSchema,
    );
  }

  getFilterOptions(projectId: string, logType: LogType): Promise<FilterOptions> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/filter-options`,
      FilterOptionsSchema,
      { params: new URLSearchParams({ logType }) },
    );
  }

  getPortfolioFilterOptions(logType: LogType): Promise<FilterOptions> {
    return this.transport.json('GET', '/portfolio/filter-options', FilterOptionsSchema, {
      params: new URLSearchParams({ logType }),
    });
  }

  listMappingProfiles(query: MappingProfileQuery = {}): Promise<MappingProfileList> {
    return this.transport.json('GET', '/mapping-profiles', MappingProfileListSchema, {
      params: mappingQueryToParams(query),
    });
  }
}
