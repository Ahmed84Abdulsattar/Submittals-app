import { assignRowKeys, type Correction, type LogType, type SubmittalRowData } from '@innovo/domain';
import { msSampleRows, row, unifiedSettings } from '../../../../../../packages/domain/src/__tests__/builders';
import { FixedClock } from '../../../platform/clock';
import type { EventBus } from '../../../platform/events';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from './close-month';
import { ExportSnapshot } from './export-snapshot';
import { GetPortfolioKpis, GetProjectKpis } from './get-kpis';
import { GetPortfolioSnapshot } from './get-portfolio-snapshot';
import { ListMonths } from './list-months';
import { MemoryStore } from './memory-store.fixture';
import { MonthCloser } from './month-closer';
import type {
  LogRow,
  ProjectDirectory,
  ReportProject,
  SourceFileDirectory,
  SourceFileStamp,
  SubmittalReader,
  UserDirectory,
} from './ports';
import { presentLatest } from './present.fixture';
import { GetSnapshot, ListSnapshotRows, ListSnapshotVersions } from './read-snapshots';
import { ListMonthsAwaitingClose } from './months-awaiting-close';
import { GetSubcontractorDirectory, GetSubcontractorProfile, SubcontractorScope } from './subcontractors';

/** Test doubles of everything the reporting use cases need, in memory. Fixture date 2026-10-19 (docs/data/fixtures). */
export const FIXTURE_DATE = '2026-10-19';
export const ADMIN_ID = 'user-admin';

export const keyed = (rows: readonly SubmittalRowData[]): LogRow[] => {
  const { keys } = assignRowKeys([...rows]);
  return rows.map((r, i) => ({ ...r, rowKey: keys[i] ?? `k${i}` }));
};

export const projectOf = (id: string, overrides: Partial<ReportProject> = {}): ReportProject => ({
  id,
  code: id.toUpperCase(),
  name: `Project ${id}`,
  status: 'ACTIVE',
  settings: unifiedSettings(14, 14),
  ...overrides,
});

/** Look up a value a test expects to exist (no non-null assertions in tests). */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new TypeError('expected a value');
  return value;
}

export interface WorldProject {
  readonly project: ReportProject;
  rows: LogRow[];
  corrections: Correction[];
  files: SourceFileStamp[];
}

function createPorts(projects: Map<string, WorldProject>) {
  const directory: ProjectDirectory = {
    find: (id) => Promise.resolve(projects.get(id)?.project ?? null),
    listActive: () =>
      Promise.resolve([...projects.values()].map((p) => p.project).filter((p) => p.status === 'ACTIVE')),
  };
  const rowsOf = (id: string, logType?: LogType) => {
    const p = projects.get(id);
    const rows = (p?.rows ?? []).filter((r) => logType === undefined || r.logType === logType);
    return { rows, corrections: p?.corrections ?? [] };
  };
  const reader: SubmittalReader = {
    loadProjectRows: (id, logType) => Promise.resolve(rowsOf(id, logType)),
    loadProjectsRows: (ids, logType) => Promise.resolve(new Map(ids.map((id) => [id, rowsOf(id, logType)] as const))),
    presentLatestRows: (id, logType, asOf) => {
      const p = projects.get(id);
      if (p === undefined) return Promise.resolve([]);
      const data = { rows: p.rows, corrections: p.corrections };
      return Promise.resolve(presentLatest(id, data, p.project.settings, logType, asOf));
    },
  };
  const filesOf = (id: string) => projects.get(id)?.files ?? [];
  const files: SourceFileDirectory = {
    activeFiles: (id) => Promise.resolve(filesOf(id)),
    activeFilesOf: (ids) => Promise.resolve(new Map(ids.map((id) => [id, filesOf(id)] as const))),
  };
  const users: UserDirectory = {
    names: (ids) => Promise.resolve(new Map(ids.map((id) => [id, `Name of ${id}`]))),
  };
  return { directory, reader, files, users };
}

/** The material sample (51 rows) per added project, the use cases wired to in-memory ports. */
export function createWorld(today: string = FIXTURE_DATE) {
  const clock = new FixedClock(new Date(`${today}T08:00:00Z`));
  const store = new MemoryStore();
  const projects = new Map<string, WorldProject>();
  const published: { name: string; payload: unknown }[] = [];
  const events: EventBus = {
    publish: (def, payload) => {
      published.push({ name: def.name, payload });
      return Promise.resolve();
    },
    subscribe: () => () => undefined,
  };
  const add = (project: ReportProject, rows: readonly SubmittalRowData[] = msSampleRows()): WorldProject => {
    const stamp = { id: `file-${project.id}`, logType: 'MS' as const, eTag: 'e1', lastSavedAt: '2026-10-18T09:00:00.000Z' };
    const entry: WorldProject = { project, rows: keyed(rows), corrections: [], files: [stamp] };
    projects.set(project.id, entry);
    return entry;
  };
  const ports = createPorts(projects);
  return { clock, events, ports, store, projects, published, add, ...createUseCases(ports, store, events, clock) };
}

function createUseCases(ports: ReturnType<typeof createPorts>, store: MemoryStore, events: EventBus, clock: FixedClock) {
  const { directory, reader, files, users } = ports;
  const closer = new MonthCloser(reader, files, store, events, clock);
  const subcontractorScope = new SubcontractorScope(directory, reader, files, clock);
  return {
    kpis: new GetProjectKpis(directory, reader, files, clock),
    portfolioKpis: new GetPortfolioKpis(directory, reader, files, clock),
    months: new ListMonths(directory, reader, files, store, clock),
    close: new CloseMonth(directory, users, closer),
    reclose: new RecloseMonth(directory, users, closer),
    closeAll: new ClosePortfolioMonth(directory, reader, files, store, users, closer, clock),
    snapshot: new GetSnapshot(store, users, directory),
    versions: new ListSnapshotVersions(store, users),
    rowsPage: new ListSnapshotRows(store, directory),
    portfolioSnapshot: new GetPortfolioSnapshot(directory, store),
    exporter: new ExportSnapshot(directory, store, users),
    awaitingClose: new ListMonthsAwaitingClose(directory, reader, files, store, clock),
    subcontractors: new GetSubcontractorDirectory(subcontractorScope),
    subcontractor: new GetSubcontractorProfile(subcontractorScope),
  };
}

export type World = ReturnType<typeof createWorld>;
export { msSampleRows, row, unifiedSettings };
