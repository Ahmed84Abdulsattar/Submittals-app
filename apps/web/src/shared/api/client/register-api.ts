import type {
  Attachment,
  AttachmentList,
  Correction,
  CorrectionListQuery,
  CorrectionPage,
  CreateComment,
  CreateCorrection,
  CreateLesson,
  Issue,
  IssueCreate,
  IssueListQuery,
  IssuePage,
  IssueUpdate,
  Lesson,
  LessonListQuery,
  LessonPage,
  PortfolioFilters,
  PortfolioSubmittalQuery,
  ResolveCorrection,
  RevisionHistory,
  Submittal,
  SubmittalComment,
  SubmittalCommentPage,
  SubmittalFilters,
  SubmittalListQuery,
  SubmittalPage,
  UpdateLesson,
  WithdrawCorrection,
} from '@innovo/contracts';

/** The register, a row's history, corrections, comments and attachments. */
export interface RegisterApi {
  /** One log type per call (D40); `subcontractor` takes names or keys. */
  listSubmittals(projectId: string, query: SubmittalListQuery): Promise<SubmittalPage>;
  listPortfolioSubmittals(query: PortfolioSubmittalQuery): Promise<SubmittalPage>;
  getSubmittal(projectId: string, submittalId: string): Promise<Submittal>;
  /** Every revision of the same Ref. (L, S, X and retired legacy rows), oldest first. */
  listRevisions(projectId: string, submittalId: string): Promise<RevisionHistory>;
  /** The register of one log type (with the given filters) as an .xlsx file. */
  exportSubmittals(projectId: string, filters: SubmittalFilters): Promise<Blob>;
  /** All projects the caller may see (or `projectIds`), one log type, as one .xlsx sheet led by a Project column. */
  exportPortfolioSubmittals(filters: PortfolioFilters): Promise<Blob>;

  /** Technical Manager only (`submittal:correct`); refused with LOG_EDITS_DISABLED when the kill switch is off. */
  createCorrection(
    projectId: string,
    submittalId: string,
    input: CreateCorrection,
  ): Promise<Correction>;
  listRowCorrections(projectId: string, submittalId: string): Promise<CorrectionPage>;
  /** Project audit trail; `status: ['CONFLICT']` is the review list. */
  listCorrections(projectId: string, query?: CorrectionListQuery): Promise<CorrectionPage>;
  withdrawCorrection(
    projectId: string,
    correctionId: string,
    input: WithdrawCorrection,
  ): Promise<Correction>;
  resolveCorrection(
    projectId: string,
    correctionId: string,
    input: ResolveCorrection,
  ): Promise<Correction>;

  listComments(projectId: string, submittalId: string): Promise<SubmittalCommentPage>;
  addComment(
    projectId: string,
    submittalId: string,
    input: CreateComment,
  ): Promise<SubmittalComment>;
  listAttachments(projectId: string, submittalId: string): Promise<AttachmentList>;
  uploadAttachment(projectId: string, submittalId: string, file: File): Promise<Attachment>;
  downloadAttachment(projectId: string, submittalId: string, attachmentId: string): Promise<Blob>;
  deleteAttachment(projectId: string, submittalId: string, attachmentId: string): Promise<void>;

  /** Impact Log and Area of Concern items: company-wide, never tied to a project (D46). */
  listIssues(query?: IssueListQuery): Promise<IssuePage>;
  createIssue(input: IssueCreate): Promise<Issue>;
  updateIssue(issueId: string, input: IssueUpdate): Promise<Issue>;

  /** Lessons learned: company-wide, never tied to a project (D46). */
  listLessons(query?: LessonListQuery): Promise<LessonPage>;
  getLesson(lessonId: string): Promise<Lesson>;
  /** Admin (`lessons:write`): add, change, delete. The author and times are set by the server. */
  createLesson(input: CreateLesson): Promise<Lesson>;
  updateLesson(lessonId: string, input: UpdateLesson): Promise<Lesson>;
  deleteLesson(lessonId: string): Promise<void>;
}
