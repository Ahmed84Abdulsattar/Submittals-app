import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { instantsOfDays } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import type { PlainFileStatus } from '../domain/file-status';
import { SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog, type FileHistoryEntry } from './file-catalog';
import { viewOf, type FileView } from './file-view';
import { PROJECT_VISIBILITY, type Actor, type ProjectVisibility } from './ports';
import { REVIEW_ROWS, type ReviewRows, type ReviewRowView } from './review-ports';

export interface FileListQuery {
  readonly projectId?: string | undefined;
  readonly logType?: LogType | undefined;
  readonly status?: readonly PlainFileStatus[] | undefined;
  readonly uploadedBy?: string | undefined;
  /** First business day (`YYYY-MM-DD`, BUSINESS_TIME_ZONE) of the upload date filter, inclusive. */
  readonly from?: string | undefined;
  /** Last business day of the filter, inclusive. */
  readonly to?: string | undefined;
}

export interface FileDetail {
  readonly file: FileView;
  readonly rowsToReview: readonly ReviewRowView[];
  /** Every time the file was read: newest first. */
  readonly history: readonly FileHistoryEntry[];
}

/** D32: every uploaded or synced file of the projects the caller can see (admins: all), newest first. */
@Injectable()
export class ListFiles {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(REVIEW_ROWS) private readonly reviews: ReviewRows,
    @Inject(PROJECT_VISIBILITY) private readonly visibility: ProjectVisibility,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'businessTimeZone'>,
  ) {}

  async execute(actor: Actor, query: FileListQuery): Promise<FileView[]> {
    const { from, to, ...filters } = query;
    const entries = await this.catalog.list({ ...filters, ...instantsOfDays(from, to, this.config.businessTimeZone) });
    const counts = await this.reviews.countsByFile(entries.map((e) => e.file.id));
    const views: FileView[] = [];
    for (const entry of entries) {
      const projectId = entry.file.projectId;
      if (!actor.isAdmin && (projectId === null || !(await this.visibility.canSee(actor, projectId)))) continue;
      const view = viewOf(entry, counts.get(entry.file.id));
      if (query.status === undefined || query.status.length === 0 || query.status.includes(view.status)) views.push(view);
    }
    return views;
  }

  async detail(actor: Actor, fileId: string): Promise<FileDetail> {
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const projectId = entry.file.projectId;
    if (!actor.isAdmin && (projectId === null || !(await this.visibility.canSee(actor, projectId)))) throw new SourceFileNotFoundError(fileId);
    const counts = await this.reviews.countsByFile([fileId]);
    return {
      file: viewOf(entry, counts.get(fileId)),
      rowsToReview: actor.isAdmin ? await this.reviews.listForFile(fileId) : [],
      history: await this.catalog.history(fileId),
    };
  }
}
