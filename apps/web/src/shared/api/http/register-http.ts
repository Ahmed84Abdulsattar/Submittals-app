import {
  AttachmentListSchema,
  AttachmentSchema,
  CorrectionPageSchema,
  CorrectionSchema,
  DataChecksSchema,
  IssueCategoryListSchema,
  IssuePageSchema,
  ProjectUpdatesSchema,
  LessonPageSchema,
  LessonSchema,
  lessonQueryToParams,
  IssueSchema,
  RevisionHistorySchema,
  SubmittalCommentPageSchema,
  SubmittalCommentSchema,
  SubmittalHistorySchema,
  SubmittalPageSchema,
  SubmittalSchema,
  correctionQueryToParams,
  dataChecksQueryToParams,
  updatesQueryToParams,
  issueQueryToParams,
  submittalQueryToParams,
  type Attachment,
  type AttachmentList,
  type Correction,
  type CorrectionListQuery,
  type CorrectionPage,
  type CreateComment,
  type CreateCorrection,
  type DataChecks,
  type DataChecksQuery,
  type ProjectUpdates,
  type UpdatesQuery,
  type Issue,
  type IssueCategoryList,
  type IssueCreate,
  type IssueListQuery,
  type IssuePage,
  type IssueType,
  type IssueUpdate,
  type PortfolioFilters,
  type CreateLesson,
  type Lesson,
  type LessonListQuery,
  type LessonPage,
  type ProposeLessonChange,
  type ReviewLesson,
  type UpdateLesson,
  type PortfolioSubmittalQuery,
  type ResolveCorrection,
  type RevisionHistory,
  type Submittal,
  type SubmittalHistory,
  type SubmittalComment,
  type SubmittalCommentPage,
  type SubmittalFilters,
  type SubmittalListQuery,
  type SubmittalPage,
  type WithdrawCorrection,
} from '@innovo/contracts';
import type { RegisterApi } from '../api-client';
import { enc, projectPath, submittalPath } from './http-base';
import { SyncHttp } from './sync-http';

const correctionPath = (projectId: string, correctionId: string): string =>
  `${projectPath(projectId)}/corrections/${enc(correctionId)}`;

/** The register, corrections, comments, attachments, issues and lessons learned. */
export abstract class RegisterHttp extends SyncHttp implements RegisterApi {
  listSubmittals(projectId: string, query: SubmittalListQuery): Promise<SubmittalPage> {
    return this.transport.json('GET', `${projectPath(projectId)}/submittals`, SubmittalPageSchema, {
      params: submittalQueryToParams(query),
    });
  }

  listPortfolioSubmittals(query: PortfolioSubmittalQuery): Promise<SubmittalPage> {
    return this.transport.json('GET', '/portfolio/submittals', SubmittalPageSchema, {
      params: submittalQueryToParams(query),
    });
  }

  getSubmittal(projectId: string, submittalId: string): Promise<Submittal> {
    return this.transport.json('GET', submittalPath(projectId, submittalId), SubmittalSchema);
  }

  listRevisions(projectId: string, submittalId: string): Promise<RevisionHistory> {
    return this.transport.json(
      'GET',
      `${submittalPath(projectId, submittalId)}/revisions`,
      RevisionHistorySchema,
    );
  }

  getSubmittalHistory(projectId: string, submittalId: string): Promise<SubmittalHistory> {
    return this.transport.json('GET', `${submittalPath(projectId, submittalId)}/history`, SubmittalHistorySchema);
  }

  getUpdates(projectId: string, query: UpdatesQuery): Promise<ProjectUpdates> {
    return this.transport.json('GET', `${projectPath(projectId)}/updates`, ProjectUpdatesSchema, { params: updatesQueryToParams(query) });
  }

  getDataChecks(projectId: string, query: DataChecksQuery): Promise<DataChecks> {
    return this.transport.json('GET', `${projectPath(projectId)}/data-checks`, DataChecksSchema, { params: dataChecksQueryToParams(query) });
  }

  exportSubmittals(projectId: string, filters: SubmittalFilters): Promise<Blob> {
    return this.transport.blob('GET', `${projectPath(projectId)}/exports/submittals`, {
      params: submittalQueryToParams(filters),
    });
  }

  exportPortfolioSubmittals(filters: PortfolioFilters): Promise<Blob> {
    return this.transport.blob('GET', '/portfolio/exports/submittals', { params: submittalQueryToParams(filters) });
  }

  createCorrection(
    projectId: string,
    submittalId: string,
    input: CreateCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${submittalPath(projectId, submittalId)}/corrections`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  listRowCorrections(projectId: string, submittalId: string): Promise<CorrectionPage> {
    return this.transport.json(
      'GET',
      `${submittalPath(projectId, submittalId)}/corrections`,
      CorrectionPageSchema,
    );
  }

  listCorrections(projectId: string, query: CorrectionListQuery = {}): Promise<CorrectionPage> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/corrections`,
      CorrectionPageSchema,
      {
        params: correctionQueryToParams(query),
      },
    );
  }

  withdrawCorrection(
    projectId: string,
    correctionId: string,
    input: WithdrawCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${correctionPath(projectId, correctionId)}/withdraw`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  resolveCorrection(
    projectId: string,
    correctionId: string,
    input: ResolveCorrection,
  ): Promise<Correction> {
    return this.transport.json(
      'POST',
      `${correctionPath(projectId, correctionId)}/resolve`,
      CorrectionSchema,
      {
        json: input,
      },
    );
  }

  listComments(projectId: string, submittalId: string): Promise<SubmittalCommentPage> {
    return this.transport.json(
      'GET',
      `${submittalPath(projectId, submittalId)}/comments`,
      SubmittalCommentPageSchema,
    );
  }

  addComment(
    projectId: string,
    submittalId: string,
    input: CreateComment,
  ): Promise<SubmittalComment> {
    return this.transport.json(
      'POST',
      `${submittalPath(projectId, submittalId)}/comments`,
      SubmittalCommentSchema,
      {
        json: input,
      },
    );
  }

  listAttachments(projectId: string, submittalId: string): Promise<AttachmentList> {
    return this.transport.json(
      'GET',
      `${submittalPath(projectId, submittalId)}/attachments`,
      AttachmentListSchema,
    );
  }

  uploadAttachment(projectId: string, submittalId: string, file: File): Promise<Attachment> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.transport.json(
      'POST',
      `${submittalPath(projectId, submittalId)}/attachments`,
      AttachmentSchema,
      {
        formData,
      },
    );
  }

  downloadAttachment(projectId: string, submittalId: string, attachmentId: string): Promise<Blob> {
    return this.transport.blob(
      'GET',
      `${submittalPath(projectId, submittalId)}/attachments/${enc(attachmentId)}`,
    );
  }

  deleteAttachment(projectId: string, submittalId: string, attachmentId: string): Promise<void> {
    return this.transport.empty(
      'DELETE',
      `${submittalPath(projectId, submittalId)}/attachments/${enc(attachmentId)}`,
    );
  }

  listIssues(query: IssueListQuery = {}): Promise<IssuePage> {
    return this.transport.json('GET', '/issues', IssuePageSchema, {
      params: issueQueryToParams(query),
    });
  }

  listIssueCategories(type: IssueType): Promise<IssueCategoryList> {
    return this.transport.json('GET', '/issues/by-category', IssueCategoryListSchema, {
      params: new URLSearchParams({ type }),
    });
  }

  createIssue(input: IssueCreate): Promise<Issue> {
    return this.transport.json('POST', '/issues', IssueSchema, { json: input });
  }

  updateIssue(issueId: string, input: IssueUpdate): Promise<Issue> {
    return this.transport.json('PATCH', `/issues/${enc(issueId)}`, IssueSchema, { json: input });
  }

  listLessons(query: LessonListQuery = {}): Promise<LessonPage> {
    return this.transport.json('GET', '/lessons', LessonPageSchema, {
      params: lessonQueryToParams(query),
    });
  }

  getLesson(lessonId: string): Promise<Lesson> {
    return this.transport.json('GET', `/lessons/${enc(lessonId)}`, LessonSchema);
  }

  createLesson(input: CreateLesson): Promise<Lesson> {
    return this.transport.json('POST', '/lessons', LessonSchema, { json: input });
  }

  updateLesson(lessonId: string, input: UpdateLesson): Promise<Lesson> {
    return this.transport.json('PATCH', `/lessons/${enc(lessonId)}`, LessonSchema, { json: input });
  }

  deleteLesson(lessonId: string): Promise<void> {
    return this.transport.empty('DELETE', `/lessons/${enc(lessonId)}`);
  }

  submitLesson(lessonId: string): Promise<Lesson> {
    return this.transport.json('POST', `/lessons/${enc(lessonId)}/submit`, LessonSchema);
  }

  reviewLesson(lessonId: string, input: ReviewLesson): Promise<Lesson> {
    return this.transport.json('POST', `/lessons/${enc(lessonId)}/review`, LessonSchema, { json: input });
  }

  proposeLessonChange(lessonId: string, input: ProposeLessonChange): Promise<Lesson> {
    return this.transport.json('PUT', `/lessons/${enc(lessonId)}/change`, LessonSchema, { json: input });
  }

  withdrawLessonChange(lessonId: string): Promise<Lesson> {
    return this.transport.json('DELETE', `/lessons/${enc(lessonId)}/change`, LessonSchema);
  }
}
