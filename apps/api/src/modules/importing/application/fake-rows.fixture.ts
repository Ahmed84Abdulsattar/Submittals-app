import { countLatest, type LogType, type RowSource, type SubmittalRowData } from '@innovo/domain';
import type { EventBus, EventDefinition } from '../../../platform/events';
import type { JsonObject } from '../../../platform/json';
import type { Snapshot } from './fake-repositories.fixture';
import type {
  Actor,
  ApplyRowsInput,
  ApplyRowsResult,
  ImportedProjectPatch,
  NewProjectFromFile,
  PlanScope,
  OldFormatCounts,
  ProjectRef,
  ProjectVisibility,
  ProjectsDirectory,
  RetiredLegacy,
  RunLock,
  StoredPlanRow,
  SyncRows,
  UnitOfWork,
} from './ports';

export class FakeProjects implements ProjectsDirectory, ProjectVisibility {
  readonly projects = new Map<string, ProjectRef>();
  readonly patches: { projectId: string; patch: ImportedProjectPatch }[] = [];
  readonly members = new Map<string, Set<string>>();
  private next = 1;

  add(code: string, status: ProjectRef['status'] = 'ACTIVE'): ProjectRef {
    const project = { id: `p${this.next++}`, code, status };
    this.projects.set(project.id, project);
    return project;
  }

  findByCode(code: string): Promise<ProjectRef | null> {
    const found = [...this.projects.values()].find((p) => p.code.toLowerCase() === code.toLowerCase());
    return Promise.resolve(found ?? null);
  }

  findById(projectId: string): Promise<ProjectRef | null> {
    return Promise.resolve(this.projects.get(projectId) ?? null);
  }

  /** Looks and adds in one step, as the unique code does in the database. */
  registerFromFile({ code, fromSharePoint }: NewProjectFromFile): Promise<ProjectRef> {
    const known = [...this.projects.values()].find((p) => p.code.toLowerCase() === code.toLowerCase());
    return Promise.resolve(known ?? this.add(code, fromSharePoint ? 'ACTIVE' : 'PENDING'));
  }

  activateFromSharePoint(projectId: string): Promise<void> {
    const project = this.projects.get(projectId);
    if (project?.status === 'PENDING') this.projects.set(projectId, { ...project, status: 'ACTIVE' });
    return Promise.resolve();
  }

  ensureFromFile(input: { code: string; name: string | null; actor: Actor }): Promise<{ project: ProjectRef; created: boolean }> {
    const code = input.code.trim();
    const found = [...this.projects.values()].find((p) => p.code.toLowerCase() === code.toLowerCase());
    if (found !== undefined) return Promise.resolve({ project: found, created: false });
    return Promise.resolve({ project: this.add(code, input.actor.isAdmin ? 'ACTIVE' : 'PENDING'), created: true });
  }

  readonly names: { projectId: string; name: string }[] = [];

  nameFromFile(projectId: string, name: string): Promise<void> {
    this.names.push({ projectId, name });
    return Promise.resolve();
  }

  applyImported(projectId: string, patch: ImportedProjectPatch): Promise<void> {
    this.patches.push({ projectId, patch });
    return Promise.resolve();
  }

  canSee(actor: Actor, projectId: string): Promise<boolean> {
    const project = this.projects.get(projectId);
    if (project === undefined) return Promise.resolve(false);
    if (actor.isAdmin) return Promise.resolve(true);
    return Promise.resolve(project.status === 'ACTIVE' && (this.members.get(actor.userId ?? '')?.has(projectId) ?? false));
  }

  snapshot: Snapshot = () => {
    const saved = new Map(this.projects);
    return () => {
      this.projects.clear();
      for (const [k, v] of saved) this.projects.set(k, v);
    };
  };
}

interface StoredRowEntry {
  readonly data: SubmittalRowData;
  readonly removedAt: string | null;
  readonly source: RowSource;
  readonly scopeFileId: string;
  readonly projectId: string;
  readonly logType: LogType;
  readonly retired: boolean;
  /** The run that retired the row (a switch to the current template). */
  readonly retiredBy?: string | null;
  readonly missingFields: readonly string[];
}

const countsOf = (rows: readonly StoredRowEntry[]): OldFormatCounts => ({ rows: rows.length, submittals: countLatest(rows.map((r) => r.data)) });

/** Rows of every project: upsert on the row key, soft removal in the scope, retirement of legacy rows. */
export class FakeRows implements SyncRows {
  readonly rows = new Map<string, StoredRowEntry>();
  failNext: Error | null = null;
  applyCalls = 0;

  private keyOf(projectId: string, rowKey: string): string {
    return `${projectId}|${rowKey}`;
  }

  loadForPlan(scope: PlanScope): Promise<readonly StoredPlanRow[]> {
    if (scope.source === 'LEGACY' && scope.sourceFileId === null) return Promise.resolve([]);
    return Promise.resolve(
      [...this.rows.entries()]
        .filter(([, r]) => this.inScope(r, scope))
        .map(([key, r]) => ({ rowKey: key.slice(key.indexOf('|') + 1), data: r.data, removedAt: r.removedAt })),
    );
  }

  private inScope(r: StoredRowEntry, scope: PlanScope): boolean {
    return (
      r.projectId === scope.projectId &&
      r.logType === scope.logType &&
      r.source === scope.source &&
      !r.retired &&
      (scope.source !== 'LEGACY' || r.scopeFileId === scope.sourceFileId)
    );
  }

  private legacy(projectId: string, logType: LogType): StoredRowEntry[] {
    return [...this.rows.values()].filter((r) => r.projectId === projectId && r.logType === logType && r.source === 'LEGACY' && r.removedAt === null);
  }

  countLiveLegacy(projectId: string, logType: LogType): Promise<OldFormatCounts> {
    return Promise.resolve(countsOf(this.legacy(projectId, logType).filter((r) => !r.retired)));
  }

  lastRetiredLegacy(projectId: string, logType: LogType): Promise<RetiredLegacy | null> {
    const syncRunId = this.legacy(projectId, logType).findLast((r) => r.retired)?.retiredBy ?? null;
    if (syncRunId === null) return Promise.resolve(null);
    const rows = this.legacy(projectId, logType).filter((r) => r.retiredBy === syncRunId);
    return Promise.resolve({ syncRunId, ...countsOf(rows), sourceFileIds: [...new Set(rows.map((r) => r.scopeFileId))] });
  }

  restoreLegacy(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    let count = 0;
    for (const [key, r] of this.rows) {
      if (r.projectId !== projectId || r.logType !== logType || r.retiredBy !== syncRunId) continue;
      this.rows.set(key, { ...r, retired: false, retiredBy: null });
      count += 1;
    }
    return Promise.resolve(count);
  }

  apply(input: ApplyRowsInput): Promise<ApplyRowsResult> {
    this.applyCalls += 1;
    if (this.failNext !== null) return Promise.reject(this.failNext);
    const { projectId, logType, source } = input;
    if (source === 'LEGACY' && input.sourceFileId !== null) this.removeScope(projectId, logType, input.sourceFileId, []);
    let retired = 0;
    if (input.retireLegacy) retired = this.retireLegacy(projectId, logType, input.syncRunId);
    this.removeScope(projectId, logType, source === 'UNIFIED' ? '' : input.fileId, input.records.map((r) => r.rowKey), source);
    for (const record of input.records) {
      this.rows.set(this.keyOf(projectId, record.rowKey), {
        data: record.data,
        removedAt: null,
        source,
        scopeFileId: input.fileId,
        projectId,
        logType,
        retired: false,
        missingFields: record.missingFields ?? [],
      });
    }
    return Promise.resolve({
      retiredLegacyRows: retired,
      correctionsResolved: 0,
      correctionsInConflict: 0,
      conflicts: [],
      afterCommit: () => Promise.resolve(),
    });
  }

  countFile(fileId: string) {
    const submittals = [...this.rows.values()].filter((r) => r.scopeFileId === fileId).length;
    return Promise.resolve({ submittals, corrections: 0, comments: 0, attachments: 0 });
  }

  /** Rows whose latest file is `fileId` go for good (the purge of a deleted file). */
  purgeFile(fileId: string): Promise<number> {
    let count = 0;
    for (const [key, r] of this.rows) {
      if (r.scopeFileId === fileId) {
        this.rows.delete(key);
        count += 1;
      }
    }
    return Promise.resolve(count);
  }

  private removeScope(projectId: string, logType: LogType, fileId: string, keep: readonly string[], source: RowSource = 'LEGACY'): void {
    for (const [key, r] of this.rows) {
      const inFile = source === 'UNIFIED' || r.scopeFileId === fileId;
      const rowKey = key.slice(key.indexOf('|') + 1);
      if (r.projectId === projectId && r.logType === logType && r.source === source && !r.retired && inFile && !keep.includes(rowKey)) {
        this.rows.set(key, { ...r, removedAt: '2026-10-19T00:00:00.000Z' });
      }
    }
  }

  private retireLegacy(projectId: string, logType: LogType, retiredBy: string): number {
    let count = 0;
    for (const [key, r] of this.rows) {
      if (r.projectId === projectId && r.logType === logType && r.source === 'LEGACY' && !r.retired && r.removedAt === null) {
        this.rows.set(key, { ...r, retired: true, retiredBy });
        count += 1;
      }
    }
    return count;
  }

  live(projectId: string, source: RowSource): number {
    return [...this.rows.values()].filter((r) => r.projectId === projectId && r.source === source && r.removedAt === null && !r.retired).length;
  }

  snapshot: Snapshot = () => {
    const saved = new Map(this.rows);
    return () => {
      this.rows.clear();
      for (const [k, v] of saved) this.rows.set(k, v);
    };
  };
}

export class FakeLock implements RunLock {
  busy = false;
  /** Every key asked for, in order. */
  readonly keys: string[] = [];

  acquire(key: string): Promise<void> {
    this.keys.push(key);
    return Promise.resolve();
  }

  tryAcquire(key: string): Promise<boolean> {
    this.keys.push(key);
    return Promise.resolve(!this.busy);
  }
}

/** Runs the work and restores every store when it throws (the database transaction of the real adapter). */
export class FakeUnitOfWork implements UnitOfWork {
  constructor(private readonly snapshots: readonly Snapshot[]) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    const restores = this.snapshots.map((s) => s());
    try {
      return await work();
    } catch (error) {
      for (const restore of restores) restore();
      throw error;
    }
  }
}

export class RecordingBus implements EventBus {
  readonly events: { name: string; payload: JsonObject }[] = [];

  publish<T extends JsonObject>(event: EventDefinition<T>, payload: T): Promise<void> {
    this.events.push({ name: event.name, payload });
    return Promise.resolve();
  }

  publishOrFail<T extends JsonObject>(event: EventDefinition<T>, payload: T): Promise<void> {
    return this.publish(event, payload);
  }

  subscribe(): () => void {
    return () => undefined;
  }

  names(): string[] {
    return this.events.map((e) => e.name.replace('importing.', ''));
  }
}

