import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_REJECTION_TARGET, NEW_PROJECT_REVIEW_DAYS, normalizeProjectCode } from '@innovo/domain';
import type { ProjectHeader as ImportedHeader, ReferenceLists } from '@innovo/importer';
import { projectSettingsFromImport } from '@innovo/importer';
import { toProjectRef } from './project-config';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { ProjectCodeTakenError, stripSurroundingQuotes, validateProjectCode } from '../domain';
import { ProjectMemberships } from '../../identity';
import {
  PROJECT_IMPORT_STORE,
  PROJECT_REPOSITORY,
  type ImportedProjectData,
  type ProjectHeader,
  type ProjectImportStore,
  type ProjectRef,
  type ProjectRepository,
} from './ports';

export interface ImportedProjectPatch {
  readonly header: ImportedHeader | null;
  readonly lists: ReferenceLists | null;
  readonly templateVersion: string | null;
  readonly at: Date;
}

export interface EnsureProjectFromFile {
  readonly code: string;
  /** Null or blank: the code is used. */
  readonly name?: string | null;
  readonly actor: { readonly id: string; readonly role: string };
}

export interface RegisterProjectFromFile {
  readonly code: string;
  readonly header: ImportedHeader | null;
  readonly lists: ReferenceLists | null;
  readonly templateVersion: string | null;
}

export interface EnsuredProject {
  readonly project: ProjectRef;
  readonly created: boolean;
}

/**
 * What the sync side (importing) needs from `projects`: look a project up, register an unknown Project Code, store what a
 * unified file says about its project, and ask whether a user may reach it.
 * Abstract class = DI token (exported from the module's index.ts).
 */
export abstract class ProjectRegistry {
  abstract findByCode(code: string): Promise<ProjectRef | null>;
  abstract findById(projectId: string): Promise<ProjectRef | null>;
  /**
   * An unknown Project Code in a SharePoint file becomes an ACTIVE project without members (admins see it and add
   * people; decision of 17 Dec 2026, no approval step since 18 Dec 2026). Idempotent per code. Audited.
   */
  abstract registerFromFile(input: RegisterProjectFromFile): Promise<ProjectRef>;
  /**
   * One-step import (D30): the project a file names. Code validated (placeholder refused with InvalidProjectCodeError),
   * matched case-insensitively; a missing project is created ACTIVE (only an admin's commit gets here). Audited.
   */
  abstract ensureProjectFromFile(input: EnsureProjectFromFile): Promise<EnsuredProject>;
  /** Header cells, review days (I4 / I5), the project's own Lists and the last synced time. Null parts stay as they are. */
  abstract applyImported(projectId: string, patch: ImportedProjectPatch): Promise<void>;
  /** The name an old-format log shows, given to a project still named by its code; any other name is kept. */
  abstract nameFromFile(projectId: string, name: string): Promise<void>;
  /** Admins reach any project; everyone else only ACTIVE projects they are a member of. */
  abstract canSee(user: { id: string; role: string }, projectId: string): Promise<boolean>;
}

/** Placeholder reviews days when a file has no I4 / I5: only used to build the status table, never stored as such. */
const NO_REVIEW_DAYS = { rev0: 1, resubmission: 1 } as const;

const toData = (lists: ReferenceLists | null): ImportedProjectData['lists'] =>
  lists === null
    ? null
    : {
        disciplines: lists.disciplines,
        categories: lists.categories,
        materialItems: lists.materialItems,
        locations: lists.locations,
        statusCodes: projectSettingsFromImport(lists, NO_REVIEW_DAYS).statusCodes,
      };


@Injectable()
export class ProjectRegistryService extends ProjectRegistry {
  constructor(
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    @Inject(PROJECT_IMPORT_STORE) private readonly store: ProjectImportStore,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    super();
  }

  async ensureProjectFromFile(input: EnsureProjectFromFile): Promise<EnsuredProject> {
    const code = validateProjectCode(input.code);
    const existing = await this.projects.findByCode(code);
    if (existing !== null) return { project: toProjectRef(existing), created: false };
    const name = stripSurroundingQuotes(input.name ?? '') || code;
    try {
      const header = await this.unitOfWork.run(async () => {
        const row = await this.createFor(code, name, input.actor);
        await this.audit.record({
          actorId: input.actor.id,
          action: 'project.created',
          entityType: 'project',
          entityId: row.id,
          projectId: row.id,
          after: { code, name, status: row.status, reason: 'created from uploaded file' },
        });
        return row;
      });
      return { project: toProjectRef(header), created: true };
    } catch (error) {
      if (!(error instanceof ProjectCodeTakenError)) throw error;
      const raced = await this.projects.findByCode(code);
      if (raced === null) throw error;
      return { project: toProjectRef(raced), created: false };
    }
  }

  private createFor(code: string, name: string, actor: { id: string }) {
    return this.projects.create(
      {
        code,
        name,
        reviewDaysRev0: NEW_PROJECT_REVIEW_DAYS,
        reviewDaysResubmission: NEW_PROJECT_REVIEW_DAYS,
        rejectionTarget: DEFAULT_REJECTION_TARGET,
        createdBy: actor.id,
      },
      this.clock.now(),
    );
  }

  async findByCode(code: string): Promise<ProjectRef | null> {
    const found = await this.projects.findByCode(code);
    return found === null ? null : toProjectRef(found);
  }

  async findById(projectId: string): Promise<ProjectRef | null> {
    const found = await this.projects.findById(projectId);
    return found === null ? null : toProjectRef(found);
  }

  registerFromFile({ code, header, lists, templateVersion }: RegisterProjectFromFile): Promise<ProjectRef> {
    return this.unitOfWork.run(async () => {
      const data = { header, lists: toData(lists), templateVersion, at: null };
      const { project, created } = await this.store.register(normalizeProjectCode(code), this.clock.now(), data);
      if (created) await this.auditSharePoint('project.created', project, 'created from SharePoint file');
      return toProjectRef(project);
    });
  }

  /** Nobody did it, so the entry has no actor. */
  private auditSharePoint(action: string, project: ProjectHeader, reason: string): Promise<void> {
    const { id, code, name, status } = project;
    return this.audit.record({ actorId: null, action, entityType: 'project', entityId: id, projectId: id, after: { code, name, status, reason } });
  }

  applyImported(projectId: string, patch: ImportedProjectPatch): Promise<void> {
    return this.store.applyImported(projectId, {
      header: patch.header,
      lists: toData(patch.lists),
      templateVersion: patch.templateVersion,
      at: patch.at,
    });
  }

  nameFromFile(projectId: string, name: string): Promise<void> {
    const trimmed = name.trim();
    return trimmed === '' ? Promise.resolve() : this.store.nameIfUnnamed(projectId, trimmed);
  }

  async canSee(user: { id: string; role: string }, projectId: string): Promise<boolean> {
    const found = await this.projects.findById(projectId);
    if (found === null) return false;
    if (user.role === 'ADMIN') return true;
    return found.status === 'ACTIVE' && (await this.memberships.isMember(user.id, projectId));
  }
}
