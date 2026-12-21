import type { SyncCounts } from '@innovo/contracts';
import { reviewKeyOf, type ReviewDecision } from '@innovo/importer';
import type { FileCatalog, FileEntry, FileFilter, FileHistoryEntry, RelevantFiles } from './file-catalog';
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

  /** The catalog's order is the order the files were stored in; "newest" below means first in that order, as before. */
  list(filter: FileFilter): Promise<FileEntry[]> {
    const listed = [...this.files.files.keys()].flatMap((id) => this.entryOf(id) ?? []).filter((e) => e.lastRun !== null);
    return Promise.resolve(filterEntries(listed, filter));
  }

  async lastImportsOf(projectIds: readonly string[]): Promise<Map<string, Date>> {
    return lastImportsOfEntries(await this.list({ projectIds }));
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

/** `FileCatalog.list` over listed entries in the catalog's order (newest first): what the database does in SQL. */
export function filterEntries(listed: readonly FileEntry[], filter: FileFilter): FileEntry[] {
  const relevant = filter.only === undefined ? null : relevantIds(listed, filter.only);
  const found = listed.filter((e) => matches(e, filter) && (relevant === null || relevant.has(e.file.id)));
  return filter.take === undefined ? found : found.slice(0, filter.take);
}

/** `FileCatalog.lastImportsOf` over the listed entries of the projects. */
export function lastImportsOfEntries(entries: readonly FileEntry[]): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const e of entries) {
    const id = e.file.projectId;
    const finished = e.lastRun?.finishedAt;
    if (id === null || finished == null || e.lastRun?.status === 'DISCARDED') continue;
    const at = new Date(finished);
    if ((out.get(id)?.getTime() ?? -Infinity) < at.getTime()) out.set(id, at);
  }
  return out;
}

function matches(e: FileEntry, filter: FileFilter): boolean {
  const { file } = e;
  return (
    (filter.projectId === undefined || file.projectId === filter.projectId) &&
    (filter.projectIds === undefined || (file.projectId !== null && filter.projectIds.includes(file.projectId))) &&
    (filter.hasProject === undefined || (file.projectId !== null) === filter.hasProject) &&
    (filter.logType === undefined || file.logType === filter.logType) &&
    (filter.sharepointItemId === undefined || file.sharepointItemId === filter.sharepointItemId) &&
    (filter.ids === undefined || filter.ids.includes(file.id))
  );
}

/** `RelevantFiles` over the listed entries: a status, the first file of each log, the first of each item that had an unmatched file. */
function relevantIds(listed: readonly FileEntry[], only: RelevantFiles): Set<string> {
  const unmatched = new Set(listed.filter((e) => e.file.projectId === null).map((e) => e.file.sharepointItemId));
  const firsts = new Map<string, string>();
  for (const { file } of listed) {
    if (only.newestOfLog === true && file.projectId !== null && !firsts.has(`log:${file.projectId}:${file.logType}`)) firsts.set(`log:${file.projectId}:${file.logType}`, file.id);
    const item = file.sharepointItemId;
    if (only.newestOfUnmatchedItem === true && item !== null && unmatched.has(item) && !firsts.has(`item:${item}`)) firsts.set(`item:${item}`, file.id);
  }
  const ofStatus = listed.filter((e) => only.statuses?.includes(e.file.status) === true).map((e) => e.file.id);
  return new Set([...firsts.values(), ...ofStatus]);
}
