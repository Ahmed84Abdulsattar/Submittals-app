import { Inject, Injectable } from '@nestjs/common';
import type { ReviewDecision } from '@innovo/importer';
import { CLOCK, type Clock } from '../../../platform/clock';
import { plainStatusOf } from '../domain/file-status';
import { NotPermittedError, ReviewRowNotFoundError, ProjectNotFoundError, SourceFileNotFoundError } from '../domain/errors';
import { FILE_CATALOG, type FileCatalog } from './file-catalog';
import { IMPORT_AUDIT, IMPORT_UNIT_OF_WORK, PROJECTS_DIRECTORY, type Actor, type ImportAudit, type ProjectsDirectory, type UnitOfWork } from './ports';
import { FileRestorer } from './restore-file';
import { REVIEW_ROWS, type ReviewRows } from './review-ports';
import { RunEvents } from './run-events';

export interface ReviewDecisionInput {
  /** Rows to decide; null = every row of the file that is still PENDING ("Accept all" / "Reject all"). */
  readonly ids: readonly string[] | null;
  readonly decision: Exclude<ReviewDecision, 'PENDING'>;
}

export interface ReviewDecisionResult {
  /** Rows whose decision was recorded. */
  readonly decided: number;
  /** Rows of the file still waiting for a decision. */
  readonly pending: number;
}

/**
 * D33: an admin accepts or rejects rows held for review (one, several, all). The decision is stored on the row (and kept when
 * a newer file carries the same Ref + Rev + values). When the file is the one in use it is applied again at once, so accepted
 * rows join the register and the KPIs and rejected ones stay out; for any other file the decision waits until it is used.
 */
@Injectable()
export class DecideReviewRows {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_CATALOG) private readonly catalog: FileCatalog,
    @Inject(REVIEW_ROWS) private readonly reviews: ReviewRows,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(FileRestorer) private readonly restorer: FileRestorer,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(RunEvents) private readonly events: RunEvents,
  ) {}

  async execute(actor: Actor, fileId: string, input: ReviewDecisionInput): Promise<ReviewDecisionResult> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const entry = await this.catalog.get(fileId);
    if (entry === null) throw new SourceFileNotFoundError(fileId);
    const { file } = entry;
    const found = await this.reviews.find(fileId, input.ids);
    const rows = input.ids === null ? found.filter((r) => r.decision === 'PENDING') : found;
    const project = file.projectId === null ? null : await this.projects.findById(file.projectId);
    const inUse = plainStatusOf({ status: file.status, undoneAt: entry.undoneAt }) === 'IN_USE';
    if (inUse && project === null) throw new ProjectNotFoundError(file.projectId ?? fileId);
    const bytes = inUse ? await this.restorer.copyOf(file) : null;
    const at = this.clock.now();
    const applied = await this.uow.run(async () => {
      const decided = await this.reviews.decide({ fileId, ids: rows.map((r) => r.id), decision: input.decision, by: actor.userId, at });
      await this.audit.record({
        projectId: file.projectId ?? '',
        actorId: actor.userId,
        action: input.decision === 'ACCEPTED' ? 'review.accepted' : 'review.rejected',
        runId: fileId,
        detail: { fileName: file.fileName, rows: decided, refs: rows.slice(0, 20).map((r) => r.ref) },
      });
      // The file in use is applied again so the decision takes effect (and is visible in the file's import history).
      const result = inUse && bytes !== null && project !== null ? await this.restorer.reapply({ actor, file, project, bytes, replacesFileId: null, at }) : null;
      return { decided, result };
    });
    await applied.result?.afterCommit();
    if (applied.result !== null) await this.events.announce(applied.result.write);
    const pending = (await this.reviews.countsByFile([fileId])).get(fileId)?.pending ?? 0;
    return { decided: applied.decided, pending };
  }

  /** Rows picked in the list, whichever files they belong to: one decision per file. */
  async executeIds(actor: Actor, ids: readonly string[], decision: ReviewDecisionInput['decision']): Promise<number> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const groups = await this.reviews.groupByFile(ids);
    if (new Set([...groups.values()].flat()).size !== new Set(ids).size) throw new ReviewRowNotFoundError();
    let decided = 0;
    for (const [fileId, rowIds] of groups) decided += (await this.execute(actor, fileId, { ids: rowIds, decision })).decided;
    return decided;
  }
}
