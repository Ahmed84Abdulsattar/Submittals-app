import type {
  LogType,
  Project,
  ProjectAdminRow,
  ProjectSyncStatus,
  ReferenceLists,
  StatusCodeDefinition,
} from '@innovo/contracts';
import type { ProjectHeader as ImportedHeader } from '@innovo/importer';
import type { DashboardFigures, ProjectSettings, SubcontractorAlias } from '@innovo/domain';
import type { ProjectCounts, ProjectStatus } from '../domain';

/** The project's own facts (header cells, review days, rejection target, status). */
export interface ProjectHeader {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly client: string | null;
  readonly consultant: string | null;
  readonly mainContractor: string | null;
  readonly reviewDaysRev0: number;
  readonly reviewDaysResubmission: number;
  readonly status: ProjectStatus;
  /** Fraction 0..1. */
  readonly rejectionTarget: number;
  /** Days after which the Excel of a log is shown as old. */
  readonly excelAgeWarningDays: number;
  readonly lastSyncedAt: Date | null;
}

export interface ProjectPatch {
  readonly name?: string;
  readonly reviewDaysRev0?: number;
  readonly reviewDaysResubmission?: number;
  readonly rejectionTarget?: number;
  readonly excelAgeWarningDays?: number;
  readonly status?: ProjectStatus;
}

export interface ProjectRepository {
  findById(id: string): Promise<ProjectHeader | null>;
  /** Project Code (cell C4), compared case-insensitively. */
  findByCode(code: string): Promise<ProjectHeader | null>;
  /** Sorted by code. `ids` limits the list; `status` limits it to one status. */
  list(filter: { readonly ids?: readonly string[]; readonly status?: ProjectStatus }): Promise<ProjectHeader[]>;
  activate(id: string, approvedBy: string, at: Date): Promise<void>;
  /** Applies the given fields (D34). */
  update(id: string, patch: ProjectPatch): Promise<void>;
  /** An ACTIVE project made by an admin. Throws `ProjectCodeTakenError` when the code exists (any case). */
  create(project: NewProject, at: Date): Promise<ProjectHeader>;
}

export interface ProjectFiles {
  readonly sourceFiles: Project['sourceFiles'];
  /** Per log, the figures kept with its current file (ADR-0027); null without one and when the file has none. */
  readonly dashboards: Readonly<Record<LogType, DashboardFigures | null>>;
}

/** The files a project is read from (read side; the sync modules write them). */
export interface ProjectFilesReader {
  filesOf(projectId: string): Promise<ProjectFiles>;
}

/** Reference lists of a project: its own Lists, else the template defaults. */
export interface ReferenceReader {
  statusCodesOf(projectId: string): Promise<StatusCodeDefinition[]>;
  listsOf(projectId: string): Promise<ReferenceLists>;
  /** The lists of many projects in a fixed number of statements (P1: the portfolio reads 40+ projects at once). */
  listsOfMany(projectIds: readonly string[]): Promise<Map<string, ReferenceLists>>;
  /** Subcontractor names merged by an admin, the same for every project (ADR-0015 A2); written by `subcontractors`. */
  subcontractorAliases(): Promise<readonly SubcontractorAlias[]>;
}

/** Figures for the project list: counts of latest rows (KPI read model) and the sync state. */
export interface ProjectFigures {
  /** Latest-row counts of ONE log type (D40: never several logs in one figure). */
  countsOf(projectIds: readonly string[], logType: LogType): Promise<Map<string, ProjectCounts>>;
  /** The logs each project has (live rows or an active source file), in the order SD, MS, AB. */
  logTypesOf(projectIds: readonly string[]): Promise<Map<string, LogType[]>>;
  syncStatusOf(projectIds: readonly string[]): Promise<Map<string, ProjectSyncStatus>>;
  /** When an old-format log of the project was last imported (always by hand); projects without one are left out. */
  oldFormatImportedAt(projectIds: readonly string[]): Promise<Map<string, Date>>;
}

export interface AuditEntry {
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly projectId: string;
  readonly after?: Record<string, unknown>;
}

export interface AuditTrail {
  record(entry: AuditEntry): Promise<void>;
}

export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');
export const PROJECT_FILES_READER = Symbol('PROJECT_FILES_READER');
export const REFERENCE_READER = Symbol('REFERENCE_READER');
export const PROJECT_FIGURES = Symbol('PROJECT_FIGURES');
export const PROJECTS_AUDIT_TRAIL = Symbol('PROJECTS_AUDIT_TRAIL');
export const PROJECTS_UNIT_OF_WORK = Symbol('PROJECTS_UNIT_OF_WORK');

/** Identity of a project for the modules that sync files. */
export interface ProjectRef {
  readonly id: string;
  readonly code: string;
  readonly status: ProjectStatus;
  readonly reviewDaysRev0: number;
  readonly reviewDaysResubmission: number;
}

/** The lists a project stores as its own (the file's `Lists` sheet), with the status table (A B C D E TR UR NS). */
export type StoredLists = Pick<
  ProjectSettings,
  'disciplines' | 'categories' | 'materialItems' | 'locations' | 'statusCodes'
>;

export interface ImportedProjectData {
  readonly header: ImportedHeader | null;
  readonly lists: StoredLists | null;
  /** Template version code of the file (e.g. unified-v1). */
  readonly templateVersion: string | null;
  /** Last synced time; null when the project is only being registered. */
  readonly at: Date | null;
}

/** Write side of what a unified file says about its project. */
export interface ProjectImportStore {
  /**
   * Idempotent per code (case-insensitive): returns the existing project, unchanged, when the code is already known. A new
   * one has no members; it is ACTIVE when `approvedAt` is given, else PENDING.
   */
  register(code: string, approvedAt: Date | null, data: ImportedProjectData): Promise<{ readonly project: ProjectHeader; readonly created: boolean }>;
  /** PENDING -> ACTIVE; false (and no change) for any other status. */
  activatePending(projectId: string, at: Date): Promise<boolean>;
  applyImported(projectId: string, data: ImportedProjectData): Promise<void>;
  /** Sets the name only while the project is named by its code (or has no name). */
  nameIfUnnamed(projectId: string, name: string): Promise<void>;
}

export const PROJECT_IMPORT_STORE = Symbol('PROJECT_IMPORT_STORE');

export interface NewProject {
  readonly code: string;
  readonly name: string;
  readonly reviewDaysRev0: number;
  readonly reviewDaysResubmission: number;
  readonly rejectionTarget: number;
  readonly createdBy: string;
}

/**
 * What the importing side knows about a project's files (D34). Defined here, IMPLEMENTED BY `importing` under the
 * public token `PROJECT_IMPORT_OVERVIEW` (importing already depends on projects, so the dependency is inverted, as with
 * `PROJECT_ACCESS`). A log's file is null when it has no file in use.
 */
export interface ProjectFilesOverview {
  readonly files: ProjectAdminRow['files'];
  readonly rowsToReview: number;
  readonly lastImportAt: Date | null;
}

export interface ProjectImportOverviewReader {
  overviewOf(projectIds: readonly string[]): Promise<Map<string, ProjectFilesOverview>>;
}

/** Public token (projects/index.ts) that `importing` provides its `ProjectImportOverviewReader` under. */
export const PROJECT_IMPORT_OVERVIEW = Symbol('PROJECT_IMPORT_OVERVIEW');
/** Internal token the admin use case reads through (resolves `PROJECT_IMPORT_OVERVIEW` across modules). */
export const IMPORT_OVERVIEW_READER = Symbol('IMPORT_OVERVIEW_READER');
