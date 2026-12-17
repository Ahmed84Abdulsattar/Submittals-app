import type { SyncCounts } from '@innovo/contracts';
import { reviewKeyOf, type ReviewDecision } from '@innovo/importer';
import type { FileCatalog, FileEntry, FileFilter, FileHistoryEntry } from './file-catalog';
import type { FakeFiles, FakeRuns, Snapshot } from './fake-repositories.fixture';
import type { FakeProjects } from './fake-rows.fixture';
import type { RunWrite } from './ports';
import type { ReviewCounts, ReviewFilter, ReviewRows, ReviewRowView, StoredDecision } from './review-ports';
import { runView } from './run-context';

interface StoredReview extends ReviewRowView {
  readonly hash: string;
}

/** `review_rows` in memory: a real run replaces the file's rows (keeping the decisions the applier carried over). */
export class FakeReviewRows implements ReviewRows {
  readonly rows: StoredReview[] = [];
  private next = 1;

  constructor(runs: FakeRuns) {
    runs.onSave = (run) => this.write(run);
  }

  /** A real run replaces the file's rows; a row that is still there keeps its id (as the database repository does). */
  private write(run: RunWrite): void {
    if (run.dryRun || run.review === undefined) return;
    const before = this.rows.filter((r) => r.fileId === run.fileId);
    for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i]?.fileId === run.fileId) this.rows.splice(i, 1);
    for (const r of run.review) {
      const same = before.findIndex((b) => reviewKeyOf(b.ref, b.rev, b.hash) === reviewKeyOf(r.ref, r.rev, r.hash));
      const id = same >= 0 ? (before.splice(same, 1)[0]?.id ?? `rr${this.next++}`) : `rr${this.next++}`;
      this.rows.push({
        id, fileId: run.fileId, projectId: run.projectId, logType: run.logType, sheet: r.sheet, rowNumber: r.rowNumber,
        ref: r.ref, rev: r.rev, missing: r.missing, decision: r.decision, decidedBy: r.decidedBy, decidedAt: r.decidedAt?.toISOString() ?? null, hash: r.hash,
        projectCode: null, projectName: null, decidedByName: null,
      });
    }
  }

  decisionsFor(projectId: string, logType: string): Promise<Map<string, StoredDecision>> {
    const out = new Map<string, StoredDecision>();
    const decided = this.rows.filter((r) => r.projectId === projectId && r.logType === logType && r.decision !== 'PENDING');
    for (const r of decided.sort((a, b) => (a.decidedAt ?? '').localeCompare(b.decidedAt ?? ''))) {
      out.set(reviewKeyOf(r.ref, r.rev, r.hash), { decision: r.decision, decidedBy: r.decidedBy, decidedAt: r.decidedAt === null ? null : new Date(r.decidedAt) });
    }
    return Promise.resolve(out);
  }

  listForFile(fileId: string, decision?: readonly ReviewDecision[]): Promise<ReviewRowView[]> {
    return Promise.resolve(this.rows.filter((r) => r.fileId === fileId && (decision === undefined || decision.includes(r.decision))));
  }

  find(fileId: string, ids: readonly string[] | null): Promise<ReviewRowView[]> {
    return Promise.resolve(this.rows.filter((r) => r.fileId === fileId && (ids === null || ids.includes(r.id))));
  }

  decide(input: { fileId: string; ids: readonly string[]; decision: ReviewDecision; by: string | null; at: Date }): Promise<number> {
    let count = 0;
    this.rows.forEach((r, i) => {
      if (r.fileId === input.fileId && input.ids.includes(r.id)) {
        this.rows[i] = { ...r, decision: input.decision, decidedBy: input.by, decidedAt: input.at.toISOString() };
        count += 1;
      }
    });
    return Promise.resolve(count);
  }

  private matching(filter: ReviewFilter): StoredReview[] {
    return this.rows.filter(
      (r) => (filter.projectId === undefined || r.projectId === filter.projectId) && (filter.fileId === undefined || r.fileId === filter.fileId) && (filter.logType === undefined || r.logType === filter.logType),
    );
  }

  search(filter: ReviewFilter, decision: readonly ReviewDecision[] | undefined, window: { skip: number; take: number }) {
    const all = this.matching(filter).filter((r) => decision === undefined || decision.length === 0 || decision.includes(r.decision));
    return Promise.resolve({ items: all.slice(window.skip, window.skip + window.take), total: all.length });
  }

  countsFor(filter: ReviewFilter): Promise<ReviewCounts> {
    const rows = this.matching(filter);
    const n = (d: ReviewDecision): number => rows.filter((r) => r.decision === d).length;
    return Promise.resolve({ pending: n('PENDING'), accepted: n('ACCEPTED'), rejected: n('REJECTED') });
  }

  groupByFile(ids: readonly string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    for (const r of this.rows) if (ids.includes(r.id)) out.set(r.fileId, [...(out.get(r.fileId) ?? []), r.id]);
    return Promise.resolve(out);
  }

  countsByFile(fileIds: readonly string[] | null): Promise<Map<string, ReviewCounts>> {
    const out = new Map<string, ReviewCounts>();
    for (const r of this.rows) {
      if (fileIds !== null && !fileIds.includes(r.fileId)) continue;
      const now = out.get(r.fileId) ?? { pending: 0, accepted: 0, rejected: 0 };
      out.set(r.fileId, {
        pending: now.pending + (r.decision === 'PENDING' ? 1 : 0),
        accepted: now.accepted + (r.decision === 'ACCEPTED' ? 1 : 0),
        rejected: now.rejected + (r.decision === 'REJECTED' ? 1 : 0),
      });
    }
    return Promise.resolve(out);
  }

  snapshot: Snapshot = () => {
    const saved = [...this.rows];
    return () => {
      this.rows.length = 0;
      this.rows.push(...saved);
    };
  };
}

/** The Files read model over the in-memory files, runs and projects. */
export class FakeCatalog implements FileCatalog {
  constructor(
    private readonly files: FakeFiles,
    private readonly runs: FakeRuns,
    private readonly projects: FakeProjects,
  ) {}

  private entryOf(id: string): FileEntry | null {
    const f = this.files.files.get(id);
    if (f === undefined) return null;
    const stored = [...this.runs.runs.values()].filter((r) => r.fileId === id && !r.dryRun).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    const run = stored[0];
    const project = f.projectId === null ? null : (this.projects.projects.get(f.projectId) ?? null);
    return {
      file: {
        id: f.id, projectId: f.projectId, logType: f.logType, source: f.source, origin: f.origin, sharepointItemId: f.sharepointItemId, eTag: f.eTag,
        path: f.path, fileName: f.fileName, lastModifiedAt: f.lastModifiedAt.toISOString(), sha256: f.sha256, storageKey: f.storageKey,
        profileId: f.profileId, status: f.status, lastSyncRunId: f.lastSyncRunId, replacesFileId: f.replacesFileId,
      },
      projectCode: project?.code ?? null,
      projectName: project?.code ?? null,
      uploadedBy: f.createdBy === null ? null : { id: f.createdBy, name: f.createdBy },
      uploadedAt: f.lastModifiedAt.toISOString(),
      undoneAt: f.undoneAt ?? null,
      missingSince: f.missingSince ?? null,
      projectArchived: project?.status === 'ARCHIVED',
      dashboardFigures: f.dashboardFigures,
      lastRun:
        run === undefined
          ? null
          : { id: run.id, status: run.status, counts: run.counts as SyncCounts, rejectReason: run.rejectReason, holds: [...run.holds], startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt.toISOString() },
    };
  }

  list(filter: FileFilter): Promise<FileEntry[]> {
    const entries = [...this.files.files.keys()].flatMap((id) => this.entryOf(id) ?? []);
    return Promise.resolve(
      entries.filter(
        (e) => e.lastRun !== null && (filter.projectId === undefined || e.file.projectId === filter.projectId) && (filter.logType === undefined || e.file.logType === filter.logType),
      ),
    );
  }

  get(fileId: string): Promise<FileEntry | null> {
    return Promise.resolve(this.entryOf(fileId));
  }

  history(fileId: string): Promise<FileHistoryEntry[]> {
    return Promise.resolve(
      [...this.runs.runs.values()]
        .filter((r) => r.fileId === fileId && !r.dryRun)
        .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
        .map((r) => ({ run: runView(r), by: null })),
    );
  }
}
