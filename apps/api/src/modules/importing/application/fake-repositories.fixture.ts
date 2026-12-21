import type { SourceFileRef } from '@innovo/contracts';
import type { LogType, RowSource } from '@innovo/domain';
import type { FileRepository, FileWrite, RunRepository, RunWrite, SharePointItem, StoredFile } from './ports';
import { runView } from './run-context';

export type Snapshot = () => () => void;

/** A stored file: the write plus the statuses the repository can move it to. */
export type FakeFile = Omit<FileWrite, 'status'> & { readonly status: StoredFile['status']; readonly undoneAt?: string | null; readonly missingSince?: string | null };

export class FakeFiles implements FileRepository {
  readonly files = new Map<string, FakeFile>();

  constructor(private readonly runs: FakeRuns) {}

  save(file: FileWrite): Promise<void> {
    const before = this.files.get(file.id);
    const undoneAt = file.status === 'ACTIVE' ? null : (before?.undoneAt ?? null);
    this.files.set(file.id, { ...file, undoneAt, missingSince: before?.missingSince ?? null });
    return Promise.resolve();
  }

  markUndone(fileId: string, at: Date): Promise<void> {
    const file = this.files.get(fileId);
    if (file !== undefined) this.files.set(fileId, { ...file, status: 'REJECTED', undoneAt: at.toISOString() });
    return Promise.resolve();
  }

  setStatus(fileIds: readonly string[], status: 'ACTIVE' | 'SUPERSEDED' | 'REJECTED'): Promise<void> {
    for (const id of fileIds) {
      const file = this.files.get(id);
      if (file !== undefined) this.files.set(id, { ...file, status });
    }
    return Promise.resolve();
  }

  get(fileId: string): Promise<StoredFile | null> {
    const file = this.files.get(fileId);
    return Promise.resolve(file === undefined ? null : toStored(file));
  }

  findActiveBySha(source: RowSource, sha256: string): Promise<StoredFile | null> {
    const file = [...this.files.values()].find((f) => f.source === source && f.status === 'ACTIVE' && f.sha256 === sha256);
    return Promise.resolve(file === undefined ? null : toStored(file));
  }

  findSharePointVersion(itemId: string, eTag: string): Promise<StoredFile | null> {
    const file = [...this.files.values()].find(
      (f) => f.sharepointItemId === itemId && f.eTag === eTag && this.runs.runs.get(f.lastSyncRunId)?.status !== 'FAILED',
    );
    return Promise.resolve(file === undefined ? null : toStored(file));
  }

  newestOfItem(itemId: string): Promise<StoredFile | null> {
    const file = [...this.files.values()].filter((f) => f.sharepointItemId === itemId && f.projectId !== null).at(-1);
    return Promise.resolve(file === undefined ? null : toStored(file));
  }

  private patch(where: (f: FakeFile) => boolean, change: Partial<FakeFile>): Promise<void> {
    for (const [id, f] of this.files) if (where(f)) this.files.set(id, { ...f, ...change });
    return Promise.resolve();
  }

  markGone(itemIds: readonly string[], at: Date): Promise<void> {
    const gone = (f: FakeFile): boolean => f.sharepointItemId !== null && itemIds.includes(f.sharepointItemId) && !f.missingSince;
    return this.patch(gone, { missingSince: at.toISOString() });
  }

  /** The fake keeps no write times: `listedAt` (files written after the listing are skipped) is checked by the integration test. */
  markGoneExcept(listedItemIds: readonly string[], _listedAt: Date, at: Date): Promise<void> {
    const gone = (f: FakeFile): boolean => f.sharepointItemId !== null && !listedItemIds.includes(f.sharepointItemId) && !f.missingSince;
    return this.patch(gone, { missingSince: at.toISOString() });
  }

  failedSharePointVersion(itemId: string, eTag: string): Promise<{ fileId: string; runId: string } | null> {
    const file = [...this.files.values()]
      .filter((f) => f.sharepointItemId === itemId && f.eTag === eTag && f.status === 'REJECTED' && this.runs.runs.get(f.lastSyncRunId)?.status === 'FAILED')
      .at(-1);
    return Promise.resolve(file === undefined ? null : { fileId: file.id, runId: file.lastSyncRunId });
  }

  markFound(itemId: string): Promise<void> {
    return this.patch((f) => f.sharepointItemId === itemId, { missingSince: null });
  }

  followItem(fileId: string, item: SharePointItem): Promise<void> {
    return this.patch((f) => f.id === fileId, { sharepointItemId: item.itemId, eTag: item.eTag, path: item.path, missingSince: null });
  }

  ofLog(projectId: string, logType: LogType): Promise<StoredFile[]> {
    return Promise.resolve([...this.files.values()].filter((f) => f.projectId === projectId && f.logType === logType).map(toStored));
  }

  activeUnifiedOf(projectIds: readonly string[]): Promise<StoredFile[]> {
    return Promise.resolve(
      [...this.files.values()]
        .filter((f) => f.projectId !== null && projectIds.includes(f.projectId) && f.source === 'UNIFIED' && f.status === 'ACTIVE')
        .sort((a, b) => a.logType.localeCompare(b.logType))
        .map(toStored),
    );
  }

  activeUnified(projectId: string, logType: LogType | null): Promise<StoredFile[]> {
    return Promise.resolve(
      [...this.files.values()]
        .filter((f) => f.projectId === projectId && f.source === 'UNIFIED' && f.status === 'ACTIVE' && (logType === null || f.logType === logType))
        .map(toStored),
    );
  }

  /** Rows pointing at a file keep it (the foreign key in the database): `kept` lists such files. */
  readonly kept = new Set<string>();

  deleteWithRuns(fileId: string): Promise<boolean> {
    if (this.kept.has(fileId)) return Promise.resolve(false);
    for (const [id, run] of this.runs.runs) if (run.fileId === fileId) this.runs.runs.delete(id);
    this.files.delete(fileId);
    return Promise.resolve(true);
  }

  list(projectId: string): Promise<SourceFileRef[]> {
    return Promise.resolve([]).then(() => [...this.files.values()].filter((f) => f.projectId === projectId).map(toRef));
  }

  snapshot: Snapshot = () => {
    const saved = new Map(this.files);
    return () => {
      this.files.clear();
      for (const [k, v] of saved) this.files.set(k, v);
    };
  };
}

const toStored = (f: FakeFile): StoredFile => ({
  id: f.id,
  projectId: f.projectId,
  logType: f.logType,
  source: f.source,
  origin: f.origin,
  sharepointItemId: f.sharepointItemId,
  eTag: f.eTag,
  path: f.path,
  fileName: f.fileName,
  lastModifiedAt: f.lastModifiedAt.toISOString(),
  sha256: f.sha256,
  storageKey: f.storageKey,
  profileId: f.profileId,
  status: f.status,
  lastSyncRunId: f.lastSyncRunId,
  replacesFileId: f.replacesFileId,
});

const toRef = (f: FakeFile): SourceFileRef => ({
  id: f.id,
  projectId: f.projectId,
  logType: f.logType,
  source: f.source,
  origin: f.origin,
  sharepointItemId: f.sharepointItemId,
  eTag: f.eTag,
  path: f.path,
  fileName: f.fileName,
  lastModified: f.lastModifiedAt.toISOString(),
  templateVersion: f.templateVersion,
  profileId: f.profileId,
  status: f.status,
  lastSyncRunId: f.lastSyncRunId,
});

export class FakeRuns implements RunRepository {
  readonly runs = new Map<string, RunWrite>();

  /** Called with every saved run (the review rows of a real run replace the file's earlier ones). */
  onSave: (run: RunWrite) => void = () => undefined;

  save(run: RunWrite): Promise<void> {
    this.runs.set(run.id, run);
    this.onSave(run);
    return Promise.resolve();
  }

  discard(runId: string, at: Date): Promise<void> {
    const run = this.runs.get(runId);
    if (run !== undefined) this.runs.set(runId, { ...run, status: 'DISCARDED', finishedAt: at, holdDecision: 'REJECTED' });
    return Promise.resolve();
  }

  find(projectId: string, runId: string) {
    const run = this.runs.get(runId);
    return Promise.resolve(run !== undefined && run.projectId === projectId ? runView(run) : null);
  }

  findAny(runId: string) {
    const run = this.runs.get(runId);
    return Promise.resolve(run === undefined ? null : runView(run));
  }

  previousApplied(projectId: string, logType: LogType, source: RowSource, before: Date, exceptFileId: string) {
    const found = [...this.runs.values()]
      .filter((r) => r.projectId === projectId && r.logType === logType && r.source === source && !r.dryRun && (r.status === 'SUCCEEDED' || r.status === 'SUCCEEDED_WITH_WARNINGS') && r.startedAt <= before && r.fileId !== exceptFileId)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
    return Promise.resolve(found === undefined ? null : runView(found));
  }

  async discardHeld(projectId: string, logType: LogType, source: RowSource, exceptRunId: string, at: Date): Promise<number> {
    const held = [...this.runs.values()].filter(
      (r) => r.projectId === projectId && r.logType === logType && r.source === source && r.status === 'NEEDS_CONFIRMATION' && r.id !== exceptRunId,
    );
    for (const run of held) await this.discard(run.id, at);
    return held.length;
  }

  snapshot: Snapshot = () => {
    const saved = new Map(this.runs);
    return () => {
      this.runs.clear();
      for (const [k, v] of saved) this.runs.set(k, v);
    };
  };
}

