import { FixedClock } from '../../../platform/clock';
import { RegisterUpload, type SourceFilesPort } from '../../integrations/sharepoint';
import { AnalyseUpload } from './analyse-upload.use-case';
import { CommitImport } from './commit-import.use-case';
import { DecideRun } from './decide-run.use-case';
import { DecideReviewRows } from './decide-review-rows.use-case';
import { DeleteFile } from './delete-file.use-case';
import { FakeCatalog, FakeReviewRows } from './fake-files-view.fixture';
import { GetAttentionSummary } from './attention-summary.use-case';
import { ListFiles } from './list-files.use-case';
import { PreviewFileAction } from './preview-file-action.use-case';
import { OldFormatLog } from './old-format-log';
import { PreviousFile } from './previous-file';
import { FileRestorer } from './restore-file';
import { ReuseFile } from './reuse-file.use-case';
import { UndoFile } from './undo-file.use-case';
import { UndoImport } from './undo-import.use-case';
import { FakeFiles, FakeRuns } from './fake-repositories.fixture';
import { FakeLock, FakeProjects, FakeRows, FakeUnitOfWork, RecordingBus } from './fake-rows.fixture';
import { customProfileId, type LegacyMapping } from '@innovo/importer';
import type { LogType } from '@innovo/domain';
import { LegacyUpload } from './legacy-upload.use-case';
import type { Actor, AuditEntry, ImportAudit, LegacyMappings, PendingUpload, PendingUploads } from './ports';
import { RunApplier } from './run-applier';
import { RunEvents } from './run-events';
import { SyncFile } from './sync-file.use-case';
import { SyncSharePointFile } from './sync-share-point-file.use-case';
import { UnreadSharePointFile } from './unread-share-point-file';
import { TriggerSync } from './trigger-sync.use-case';
import { InProcessWorkbookReader } from './workbook-jobs';

/** Unit tests read workbooks in this thread; the worker-thread pool has its own tests. */
const reader = new InProcessWorkbookReader();

/** In-memory doubles of every port of importing, wired into the whole pipeline (with transaction rollback). */
export { FakeFiles, FakeRuns, FakeLock, FakeProjects, FakeRows, FakeUnitOfWork, RecordingBus };

export class RecordingAudit implements ImportAudit {
  readonly entries: AuditEntry[] = [];

  record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

export class FakeMappings implements LegacyMappings {
  readonly saved = new Map<string, LegacyMapping>();
  readonly versions = new Map<string, number>();

  find(projectCode: string, logType: LogType): Promise<LegacyMapping | null> {
    if (logType === 'AB') return Promise.resolve(null);
    return Promise.resolve(this.saved.get(customProfileId(projectCode, logType)) ?? null);
  }

  listFor(projectCode: string): Promise<{ mapping: LegacyMapping; savedAt: string }[]> {
    const prefix = customProfileId(projectCode, 'SD').replace(/-sd$/, '-');
    return Promise.resolve([...this.saved].filter(([id]) => id.startsWith(prefix)).map(([, mapping]) => ({ mapping, savedAt: '2026-10-19T08:00:00.000Z' })));
  }

  save(projectCode: string, mapping: LegacyMapping): Promise<{ profileId: string; version: number }> {
    const id = customProfileId(projectCode, mapping.logType);
    this.versions.set(id, (this.versions.get(id) ?? 0) + 1);
    this.saved.set(id, mapping);
    return Promise.resolve({ profileId: id, version: this.versions.get(id) ?? 1 });
  }
}

export class FakePending implements PendingUploads {
  readonly uploads = new Map<string, PendingUpload>();

  save(upload: PendingUpload): Promise<void> {
    this.uploads.set(upload.uploadId, upload);
    return Promise.resolve();
  }

  find(uploadId: string, projectId: string, now: Date): Promise<PendingUpload | null> {
    const u = this.uploads.get(uploadId);
    const fresh = u !== undefined && now.getTime() - new Date(u.createdAt).getTime() < 86_400_000;
    return Promise.resolve(u !== undefined && u.projectId === projectId && fresh ? u : null);
  }

  findById(uploadId: string, now: Date): Promise<PendingUpload | null> {
    const u = this.uploads.get(uploadId);
    return Promise.resolve(u !== undefined && now.getTime() - new Date(u.createdAt).getTime() < 86_400_000 ? u : null);
  }

  delete(uploadId: string): Promise<void> {
    this.uploads.delete(uploadId);
    return Promise.resolve();
  }
}

export const ADMIN: Actor = { userId: 'u-admin', isAdmin: true, permissions: new Set(['sync:run', 'legacy:import', 'legacy:switch']) };
export const ENGINEER: Actor = { userId: 'u-eng', isAdmin: false, permissions: new Set(['sync:run']) };

interface FileDeps {
  readonly clock: FixedClock;
  readonly projects: FakeProjects;
  readonly files: FakeFiles;
  readonly runs: FakeRuns;
  readonly rows: FakeRows;
  readonly uow: FakeUnitOfWork;
  readonly sources: SourceFilesPort;
  readonly mappings: FakeMappings;
  readonly audit: RecordingAudit;
  readonly applier: RunApplier;
  readonly events: RunEvents;
  readonly reviews: FakeReviewRows;
  readonly catalog: FakeCatalog;
}

/** The Files and review use cases (D32, D33) on the same doubles. */
function fileUseCases(d: FileDeps) {
  const { clock, projects, files, runs, rows, uow, sources, mappings, audit, applier, events, reviews, catalog } = d;
  const restorer = new FileRestorer(clock, sources, mappings, applier, reader);
  const previousOf = new PreviousFile(files, runs);
  const oldFormat = new OldFormatLog(files, rows, audit);
  const undo = new UndoImport(clock, projects, files, runs, rows, uow, restorer, previousOf, audit, events, oldFormat);
  return {
    restorer,
    undo,
    undoFile: new UndoFile(catalog, undo),
    reuse: new ReuseFile(clock, projects, files, catalog, uow, restorer, audit, events, oldFormat),
    deleteFile: new DeleteFile(clock, projects, files, catalog, rows, uow, restorer, previousOf, audit, events, oldFormat),
    decideReview: new DecideReviewRows(clock, projects, catalog, reviews, uow, restorer, audit, events),
    preview: new PreviewFileAction(catalog, files, previousOf, rows, projects, oldFormat),
    listFiles: new ListFiles(catalog, reviews, projects),
    attention: new GetAttentionSummary(catalog, reviews),
  };
}

/** The whole pipeline wired on the doubles. The clock is pinned to the MS sample's report date. */
export function buildWorld() {
  const projects = new FakeProjects();
  const runs = new FakeRuns();
  const files = new FakeFiles(runs);
  const rows = new FakeRows();
  const lock = new FakeLock();
  const bus = new RecordingBus();
  const audit = new RecordingAudit();
  const mappings = new FakeMappings();
  const pending = new FakePending();
  const stored = new Map<string, Uint8Array>();
  const keep = new RegisterUpload({
    put: (key, bytes) => Promise.resolve(void stored.set(key, bytes)),
    get: (key) => Promise.resolve(stored.get(key) ?? null),
  }, { get: () => Promise.resolve(null), set: () => Promise.resolve(), delete: () => Promise.resolve() });
  const sharepoint = new Map<string, Uint8Array>();
  const sources: SourceFilesPort = {
    pollChanges: () => Promise.resolve({ files: [], goneItemIds: [], nextToken: '' }),
    download: (ref) => {
      const bytes = ref.startsWith('sp:') ? sharepoint.get(ref.slice(3)) : stored.get(ref.slice('upload:'.length));
      return bytes === undefined ? Promise.reject(new TypeError(`no bytes for ${ref}`)) : Promise.resolve(bytes);
    },
    describe: () => Promise.resolve(null),
  };
  const clock = new FixedClock(new Date('2026-10-19T08:00:00.000Z'));
  const reviews = new FakeReviewRows(runs);
  const catalog = new FakeCatalog(files, runs, projects);
  const uow = new FakeUnitOfWork([projects.snapshot, files.snapshot, runs.snapshot, rows.snapshot, reviews.snapshot]);
  const applier = new RunApplier(lock, projects, rows, files, runs, { manyRemoved: 0.2, tooManySkipped: 0.25 }, reviews);
  const events = new RunEvents(bus);
  const sync = new SyncFile(clock, projects, projects, files, runs, uow, applier, events, keep, reader);
  const decide = new DecideRun(clock, projects, files, runs, uow, sources, applier, events, audit, mappings, reader);
  const legacyUpload = new LegacyUpload(clock, projects, files, mappings, pending, audit, sources, keep, sync, reader);
  const analyse = new AnalyseUpload(clock, projects, projects, files, rows, pending, { manyRemoved: 0.2, tooManySkipped: 0.25 }, keep, reader, runs);
  const commit = new CommitImport(clock, projects, projects, files, pending, sources, audit, sync, legacyUpload, reader);
  const files2 = fileUseCases({ clock, projects, files, runs, rows, uow, sources, mappings, audit, applier, events, reviews, catalog });
  const trigger = new TriggerSync(files, sources, sync);
  const sharePointFile = new SyncSharePointFile(files, sources, sync, new UnreadSharePointFile(clock, files, runs, uow, events), projects);
  return { analyse, commit, ...files2, reviews, catalog, projects, runs, files, rows, lock, bus, audit, mappings, pending, legacyUpload, stored, sharepoint, sync, decide, trigger, sharePointFile };
}

export type World = ReturnType<typeof buildWorld>;
