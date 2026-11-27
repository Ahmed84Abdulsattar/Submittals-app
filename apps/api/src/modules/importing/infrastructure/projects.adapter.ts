import { Inject, Injectable } from '@nestjs/common';
import type { ReferenceLists, ProjectHeader } from '@innovo/importer';
import { ProjectRegistry } from '../../projects';
import type {
  Actor,
  ImportedProjectPatch,
  ProjectRef,
  ProjectVisibility,
  ProjectsDirectory,
} from '../application/ports';

/** `importing` -> `projects`: look up, register and update projects through `ProjectRegistry` (projects/index.ts). */
@Injectable()
export class ProjectsAdapter implements ProjectsDirectory, ProjectVisibility {
  constructor(@Inject(ProjectRegistry) private readonly registry: ProjectRegistry) {}

  findByCode(code: string): Promise<ProjectRef | null> {
    return this.registry.findByCode(code);
  }

  findById(projectId: string): Promise<ProjectRef | null> {
    return this.registry.findById(projectId);
  }

  createPending(
    header: ProjectHeader | null,
    code: string,
    lists: ReferenceLists | null,
    templateVersion: string | null,
  ): Promise<ProjectRef> {
    return this.registry.createPending(header, code, lists, templateVersion);
  }

  async ensureFromFile(input: { readonly code: string; readonly name: string | null; readonly actor: Actor }) {
    const { userId, isAdmin } = input.actor;
    return this.registry.ensureProjectFromFile({
      code: input.code,
      name: input.name,
      actor: { id: userId ?? '', role: isAdmin ? 'ADMIN' : 'MEMBER' },
    });
  }

  applyImported(projectId: string, patch: ImportedProjectPatch): Promise<void> {
    return this.registry.applyImported(projectId, patch);
  }

  nameFromFile(projectId: string, name: string): Promise<void> {
    return this.registry.nameFromFile(projectId, name);
  }

  async canSee(actor: Actor, projectId: string): Promise<boolean> {
    if (actor.userId === null) return true;
    return this.registry.canSee({ id: actor.userId, role: actor.isAdmin ? 'ADMIN' : 'MEMBER' }, projectId);
  }
}
