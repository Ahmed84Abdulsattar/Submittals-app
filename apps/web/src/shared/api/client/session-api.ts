import type {
  AppConfig,
  ChangePassword,
  CreatedUser,
  CreateProject,
  CreateUser,
  DemoAccount,
  DemoConfig,
  FilterOptions,
  HealthResponse,
  Login,
  LogType,
  MappingProfileList,
  MappingProfileQuery,
  Me,
  Project,
  ProjectAdminList,
  ProjectDeletePreview,
  ProjectImage,
  ProjectImageFocal,
  ProjectImageSize,
  ProjectList,
  ProjectMembers,
  ReferenceLists,
  ResetDemoResponse,
  ResetPasswordResponse,
  SharePointDeviceCode,
  SharePointPollResponse,
  SharePointStatus,
  UpdateProject,
  UpdateUser,
  User,
  UserList,
} from '@innovo/contracts';

/** Session, configuration and mock-only helpers. */
export interface SessionApi {
  health(): Promise<HealthResponse>;
  getAppConfig(): Promise<AppConfig>;
  /** The caller and the permissions the UI uses to show or hide controls. */
  getMe(): Promise<Me>;
  /** Admin (`users:manage`): every account. */
  listUsers(): Promise<UserList>;
  /** Admin: creates a local account (ADR-0013). The temporary password is in the answer once; the user must change it. */
  createUser(input: CreateUser): Promise<CreatedUser>;
  /** Admin: role, name, status (disable), project membership. */
  updateUser(userId: string, input: UpdateUser): Promise<User>;
  /** Admin: a new temporary password (shown once); unlocks the account. */
  resetUserPassword(userId: string): Promise<ResetPasswordResponse>;
  /** Admin: the SharePoint connection (ADR-0008): enabled, auth mode, sign-in state, signed-in account, last poll, folders. */
  getSharePointStatus(): Promise<SharePointStatus>;
  /** Admin: starts the device-code sign-in (delegated mode). 409 CONFLICT when sync is off or no sign-in is needed. */
  startSharePointSignIn(): Promise<SharePointDeviceCode>;
  /** Admin: polls the watched folders now (202). 409 CONFLICT (SHAREPOINT_DISABLED) when sync is off. */
  pollSharePoint(): Promise<SharePointPollResponse>;
  /** E-mail + password. 401 INVALID_CREDENTIALS, 423 ACCOUNT_LOCKED after 5 failures. */
  login(input: Login): Promise<Me>;
  logout(): Promise<void>;
  changePassword(input: ChangePassword): Promise<void>;
  /** Mock mode only: the seeded demo logins, for the login page. Live mode: an empty list. */
  demoAccounts(): Promise<DemoAccount[]>;
  /** Mock mode only: flips the corrections kill switch (ALLOW_LOG_EDITS) at runtime. */
  setDemoConfig(input: DemoConfig): Promise<AppConfig>;
  /** Mock mode only: restores the seeded demo data. */
  resetDemoData(): Promise<ResetDemoResponse>;
}

/** Projects, portfolio, reference data and project administration. */
export interface ProjectsApi {
  /**
   * Every project the caller may see; admins also see PENDING ones. Figures of one log (`logType`, SD when omitted, D40);
   * `logTypes` of each row lists the logs the project has.
   */
  listProjects(logType?: LogType): Promise<ProjectList>;
  /** ACTIVE projects only (the portfolio dashboard), figures of one log (SD when omitted). */
  listPortfolioProjects(logType?: LogType): Promise<ProjectList>;
  getProject(projectId: string): Promise<Project>;
  /**
   * Admin (`projects:create`): creates an ACTIVE project by hand. 409 PROJECT_CODE_TAKEN when the code exists (any case).
   * Omitted review days / rejection target take the defaults (14, 14, 10 %).
   */
  createProject(input: CreateProject): Promise<Project>;
  /** Admin (D34): every project, whatever its status, with files, rows to review and members. */
  listAdminProjects(): Promise<ProjectAdminList>;
  /**
   * Admin (D34): name, review days, rejection target, Active / Archived. At least one field. A PENDING project becomes
   * ACTIVE only through `approveProject` (409 CONFLICT otherwise).
   */
  updateProject(projectId: string, input: UpdateProject): Promise<Project>;
  /** Admin: PENDING -> ACTIVE and assigns users. */
  approveProject(projectId: string, input: ProjectMembers): Promise<Project>;
  /** Admin: changes the users of a project. */
  setProjectMembers(projectId: string, input: ProjectMembers): Promise<Project>;
  /** Admin (`projects:delete`): what deleting the project removes for good, for the confirm dialog. */
  getProjectDeletePreview(projectId: string): Promise<ProjectDeletePreview>;
  /** Admin (`projects:delete`): deletes the project and all its data for good. 409 PROJECT_BUSY while a sync runs. */
  deleteProject(projectId: string): Promise<void>;
  /**
   * Admin (`projects:image`, D43): uploads or replaces the project photo (JPG, PNG or WebP, max 5 MB). The server
   * re-encodes it; the focal point starts at the default. 413 PAYLOAD_TOO_LARGE, 415 UNSUPPORTED_MEDIA_TYPE, 422 IMAGE_INVALID.
   */
  uploadProjectImage(projectId: string, file: File): Promise<ProjectImage>;
  /** Admin (`projects:image`): moves the focal point (the bytes and urls stay). 404 when there is no photo. */
  updateProjectImageFocal(projectId: string, focal: ProjectImageFocal): Promise<ProjectImage>;
  /** Admin (`projects:image`): removes the photo. 404 when there is none. */
  deleteProjectImage(projectId: string): Promise<void>;
  /**
   * The photo bytes of one rendition (banner by default). Screens use `image.url` / `image.thumbUrl` in an `<img>`
   * instead; this is for tests and downloads.
   */
  getProjectImage(projectId: string, size?: ProjectImageSize): Promise<Blob>;
  getReferenceLists(projectId: string): Promise<ReferenceLists>;
  /** Distinct values of one log (D40). */
  getFilterOptions(projectId: string, logType: LogType): Promise<FilterOptions>;
  /** The same across every active project the caller may see, in one request. */
  getPortfolioFilterOptions(logType: LogType): Promise<FilterOptions>;
  listMappingProfiles(query?: MappingProfileQuery): Promise<MappingProfileList>;
}
