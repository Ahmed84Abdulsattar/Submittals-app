import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { plainStatusOf, type PlainFileStatus } from '../domain/file-status';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { REVIEW_ROWS, type ReviewRows } from './review-ports';

export interface LogFileOverview {
  readonly id: string | null;
  readonly fileName: string | null;
  readonly status: PlainFileStatus | null;
  /** ISO. */
  readonly uploadedAt: string | null;
}

/** Per project: the current file of each log, the rows still to review, and when a file was last imported (D34). */
export interface ProjectImportSummary {
  readonly SD: LogFileOverview;
  readonly MS: LogFileOverview;
  readonly AB: LogFileOverview;
  readonly rowsToReview: number;
  readonly lastImportAt: Date | null;
}

/** Public read port of `importing` for the admin Projects page (exported from index.ts). */
export abstract class ProjectImportOverview {
  abstract overviewOf(projectIds: readonly string[]): Promise<Map<string, ProjectImportSummary>>;
}

const NONE: LogFileOverview = { id: null, fileName: null, status: null, uploadedAt: null };

/** The files that are in use or waiting: the current file of each log and the rows still to review (N2: not every version). */
export const IN_USE_OR_WAITING = ['ACTIVE', 'MISSING', 'PENDING'] as const;

@Injectable()
export class ProjectImportOverviewService extends ProjectImportOverview {
  constructor(
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(REVIEW_ROWS) private readonly reviews: ReviewRows,
  ) {
    super();
  }

  async overviewOf(projectIds: readonly string[]): Promise<Map<string, ProjectImportSummary>> {
    const wanted = new Set(projectIds);
    const entries = (await this.catalog.list({ projectIds: [...wanted], only: { statuses: IN_USE_OR_WAITING } })).filter(
      (e) => e.file.projectId !== null && wanted.has(e.file.projectId),
    );
    const counts = await this.reviews.countsByFile(entries.map((e) => e.file.id));
    const lastImports = await this.catalog.lastImportsOf([...wanted]);
    const out = new Map<string, ProjectImportSummary>();
    for (const id of wanted) out.set(id, { SD: NONE, MS: NONE, AB: NONE, rowsToReview: 0, lastImportAt: lastImports.get(id) ?? null });
    // Newest first: the first in-use file of a log is its current file.
    for (const e of entries) {
      const id = e.file.projectId ?? '';
      const now = out.get(id);
      if (now === undefined) continue;
      const status = plainStatusOf({ status: e.file.status, undoneAt: e.undoneAt });
      const log: LogType = e.file.logType;
      const current = status === 'IN_USE' && now[log].fileName === null ? { id: e.file.id, fileName: e.file.fileName, status, uploadedAt: e.uploadedAt } : now[log];
      const pending = status === 'IN_USE' || status === 'WAITING' ? (counts.get(e.file.id)?.pending ?? 0) : 0;
      out.set(id, { ...now, [log]: current, rowsToReview: now.rowsToReview + pending });
    }
    return out;
  }
}
