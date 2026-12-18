import { assignRowKeys, type Correction, type LogType, type SubmittalRowData } from '@innovo/domain';
import { msSampleRows, row, unifiedSettings } from '../../../../../../packages/domain/src/__tests__/builders';
import { FixedClock, isoDateIn, type Clock } from '../../../platform/clock';
import type { EventBus } from '../../../platform/events';
import { CloseBaseline } from './close-baseline';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from './close-month';
import { ExportMonthReport } from './export-month-report';
import { ExportSnapshot } from './export-snapshot';
import { MonthDocuments } from './month-documents';
import { GetPortfolioKpis, GetProjectKpis } from './get-kpis';
import { GetProjectPackages } from './get-packages';
import { GetPortfolioSnapshot } from './get-portfolio-snapshot';
import { ListMonths } from './list-months';
import { MemoryStore } from './memory-store.fixture';
import { MonthCloser } from './month-closer';
import { MemoryReportStore } from './month-report-store.fixture';
import { GetMonthReport, SaveMonthReport } from './month-report';
import { MonthReportFreezer } from './month-report-freezer';
import type { MonthReportDocument, MonthReportPdf } from './month-report-pdf';
import type { MonthReportIssue } from '@innovo/contracts';
import type { ReportingUnitOfWork } from './month-report.ports';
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
import { RunMonthEnd } from './run-month-end';
import { GetSubcontractorDirectory, GetSubcontractorLogs, GetSubcontractorProfile, SubcontractorScope } from './subcontractors';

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
  let day = new FixedClock(new Date(`${today}T08:00:00Z`));
  const clock: Clock = { now: () => day.now(), today: () => day.today() };
  const setToday = (next: string): void => {
    day = new FixedClock(new Date(`${next}T08:00:00Z`));
  };
  const store = new MemoryStore();
  const projects = new Map<string, WorldProject>();
  const published: { name: string; payload: unknown }[] = [];
  const publish: EventBus['publish'] = (def, payload) => {
    published.push({ name: def.name, payload });
    return Promise.resolve();
  };
  const events: EventBus = {
    publish,
    publishOrFail: publish,
    subscribe: () => () => undefined,
  };
  const add = (project: ReportProject, rows: readonly SubmittalRowData[] = msSampleRows()): WorldProject => {
    const stamp = { id: `file-${project.id}`, logType: 'MS' as const, eTag: 'e1', lastSavedAt: '2026-10-18T09:00:00.000Z' };
    const entry: WorldProject = { project, rows: keyed(rows), corrections: [], files: [stamp] };
    projects.set(project.id, entry);
    return entry;
  };
  const ports = createPorts(projects);
  return { clock, setToday, events, ports, store, projects, published, add, ...createUseCases(ports, store, events, clock) };
}

const subcontractorUseCases = (scope: SubcontractorScope) => ({
  subcontractors: new GetSubcontractorDirectory(scope),
  subcontractor: new GetSubcontractorProfile(scope),
  subcontractorLogs: new GetSubcontractorLogs(scope),
});

const day = { of: (instant: string) => isoDateIn(new Date(instant), 'Asia/Dubai') };

/** Keeps the reports that were asked to be drawn; the drawing itself is tested in infrastructure/pdf. */
function memoryPdf() {
  const printed: MonthReportDocument[] = [];
  const pdf: MonthReportPdf = {
    render: (logs) => {
      printed.push(...logs);
      return new TextEncoder().encode('%PDF-');
    },
  };
  return { printed, pdf };
}

function createUseCases(ports: ReturnType<typeof createPorts>, store: MemoryStore, events: EventBus, clock: Clock) {
  const { directory, reader, files, users } = ports;
  const reports = new MemoryReportStore();
  const issues: MonthReportIssue[] = [];
  const imports = { pending: 0 };
  const freezer = new MonthReportFreezer(
    reports,
    { ofProject: () => Promise.resolve(issues) },
    { rowsToReview: () => Promise.resolve(imports.pending) },
    day,
  );
  const { printed, pdf } = memoryPdf();
  const documents = new MonthDocuments(store, users, reports, day);
  const plain = <T>(work: () => Promise<T>) => work();
  const unitOfWork: ReportingUnitOfWork = { run: plain, runConsistent: plain };
  const closer = new MonthCloser(directory, reader, files, store, events, clock, freezer, reports, unitOfWork);
  const report = new GetMonthReport(directory, reader, files, store, reports, users, freezer, clock);
  const awaitingClose = new ListMonthsAwaitingClose(directory, reader, files, store, clock, reports);
  return {
    kpis: new GetProjectKpis(directory, reader, files, clock),
    portfolioKpis: new GetPortfolioKpis(directory, reader, files, clock),
    packages: new GetProjectPackages(directory, reader, files, clock),
    months: new ListMonths(directory, reader, files, store, clock),
    close: new CloseMonth(users, closer),
    baseline: new CloseBaseline(directory, reader, files, store, closer, clock),
    reclose: new RecloseMonth(users, closer),
    closeAll: new ClosePortfolioMonth(directory, users, closer, clock),
    snapshot: new GetSnapshot(store, users, directory),
    versions: new ListSnapshotVersions(store, users),
    rowsPage: new ListSnapshotRows(store, directory),
    portfolioSnapshot: new GetPortfolioSnapshot(directory, store),
    ...{ exporter: new ExportSnapshot(directory, store, documents, pdf), reportExporter: new ExportMonthReport(directory, documents, pdf) },
    ...{ printed, reports, issues, imports, report, unitOfWork },
    saveReport: new SaveMonthReport(reports, report, freezer, unitOfWork, clock),
    monthEnd: new RunMonthEnd(awaitingClose, reports, directory, closer, clock),
    awaitingClose,
    ...subcontractorUseCases(new SubcontractorScope(directory, reader, files, clock)),
  };
}

export type World = ReturnType<typeof createWorld>;
export { msSampleRows, row, unifiedSettings };
