import type {
  Attachment,
  AttachmentList,
  Correction,
  CorrectionFilters,
  CorrectionListQuery,
  CorrectionPage,
  CreateComment,
  CreateCorrection,
  CreateLesson,
  DataChecks,
  DataChecksQuery,
  Issue,
  IssueCategoryList,
  IssueCreate,
  IssueListQuery,
  IssuePage,
  IssueType,
  IssueUpdate,
  Lesson,
  LessonListQuery,
  LessonPage,
  ProposeLessonChange,
  ReviewLesson,
  PortfolioCorrectionFilters,
  PortfolioCorrectionQuery,
  PortfolioFilters,
  PortfolioSubmittalQuery,
  PortfolioUpdates,
  PortfolioUpdatesQuery,
  ProjectUpdates,
  ResolveCorrection,
  RevisionHistory,
  Submittal,
  SubmittalHistory,
  SubmittalComment,
  SubmittalCommentPage,
  SubmittalFilters,
  SubmittalListQuery,
  SubmittalPage,
  UpdateLesson,
  UpdatesQuery,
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
  /** Over every revision of the same Ref.: who had it and for how long, and what later files changed (ADR-0024). */
  getSubmittalHistory(projectId: string, submittalId: string): Promise<SubmittalHistory>;
  /** What the Excel files changed in one log: since the latest file that changed it, or in the last 7 or 30 days. */
  getUpdates(projectId: string, query: UpdatesQuery): Promise<ProjectUpdates>;
  /** How much changed in one log in the last 7 or 30 days, per active project. */
  getPortfolioUpdates(query: PortfolioUpdatesQuery): Promise<PortfolioUpdates>;
  /** The mistakes to put right in the Excel of one log, and subcontractor names that look like one another. */
  getDataChecks(projectId: string, query: DataChecksQuery): Promise<DataChecks>;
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
  /** The same list across the active projects the caller may see. */
  listPortfolioCorrections(query?: PortfolioCorrectionQuery): Promise<CorrectionPage>;
  /** Every match (no paging) as one .xlsx sheet, the project code first. */
  exportCorrections(projectId: string, filters: CorrectionFilters): Promise<Blob>;
  exportPortfolioCorrections(filters: PortfolioCorrectionFilters): Promise<Blob>;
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
  /** ADR-0023: open and closed issues per category, over the whole sheet. */
  listIssueCategories(type: IssueType): Promise<IssueCategoryList>;
  createIssue(input: IssueCreate): Promise<Issue>;
  updateIssue(issueId: string, input: IssueUpdate): Promise<Issue>;

  /** Lessons learned: company-wide, never tied to a project (D46); the ones the caller may see (ADR-0022). */
  listLessons(query?: LessonListQuery): Promise<LessonPage>;
  getLesson(lessonId: string): Promise<Lesson>;
  /** `lessons:write`: a new lesson is a draft of the caller, who edits it until it is submitted. */
  createLesson(input: CreateLesson): Promise<Lesson>;
  updateLesson(lessonId: string, input: UpdateLesson): Promise<Lesson>;
  deleteLesson(lessonId: string): Promise<void>;
  /** The author sends a draft or a returned lesson to the reviewers. */
  submitLesson(lessonId: string): Promise<Lesson>;
  /** `lessons:approve`: approve or return (with a note) what is waiting, the lesson or its proposed change. */
  reviewLesson(lessonId: string, input: ReviewLesson): Promise<Lesson>;
  /** A change to an approved lesson, kept beside the approved text until a reviewer approves it. */
  proposeLessonChange(lessonId: string, input: ProposeLessonChange): Promise<Lesson>;
  withdrawLessonChange(lessonId: string): Promise<Lesson>;
}
