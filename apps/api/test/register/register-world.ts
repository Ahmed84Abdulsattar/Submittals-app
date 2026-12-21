import { addDays, defaultProjectSettings, rowKeyOf, type ConsultantCode, type LogType, type ProjectSettings, type SubmittalRowData } from '@innovo/domain';
import { SubmittalLog, type FileRecord } from '../../src/modules/submittals';
import { PROJECT_DIRECTORY, type ProjectDirectory, type ReportProject } from '../../src/modules/reporting/application/ports';
import { PROJECT_SETTINGS_READER } from '../../src/modules/submittals/application/ports';
import { CLOCK, type Clock } from '../../src/platform/clock';
import { actorContext } from '../../src/platform/actor-context';
import { createProject, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Harness } from '../submittals/support';

/**
 * The data set of the register index suites (ADR-0029 "Proof"): 3 projects x SD / MS / AB from a seeded generator, with
 * duplicate Ref.+Rev., Refs that differ in case and spaces, TR rows, rejected revisions, retired legacy rows with
 * calculated overdue, live legacy rows, removed rows, merged-subcontractor spellings, blank and unknown values, non-ASCII
 * text, punctuation and digits in sorted text, and dates on each side of the report day and of the 14 / 28 day windows.
 * The settings and the business day can change between checks (a mutable reader and clock replace the harness's).
 */

export const START_DAY = '2026-10-19';
export type Random = () => number;

/** mulberry32: the same sequence for the same seed. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(rand: Random, values: readonly T[]): T => values[Math.floor(rand() * values.length)] as T;
const int = (rand: Random, from: number, to: number): number => from + Math.floor(rand() * (to - from + 1));
const maybe = <T>(rand: Random, p: number, value: () => T): T | null => (rand() < p ? value() : null);

const SUBCONTRACTORS = ['Alpha Co', 'ALPHA CO.', 'M/s Alpha L.L.C.', 'Beta', 'beta ', 'Gulf Stl', 'Gulf Steel', 'Ωmega Ltd', 'Émile & Fils', 'zeta', 'Zeta', '10 Builders', '(none)', '', 'a-b c'];
const TITLES = ['Slab reinforcement', 'Façade mock-up', 'Stair #3', 'a-b c', 'Ünder floor', 'level 2 SLAB', '10x10 grid', '_underscore', 'Zebra crossing'];
const CATEGORIES = ['1.04 Concrete Works', '2.01 Joinery', ' 1.04  concrete works ', 'Unknown Cat', 'Ärger Works'];
const ITEMS = ['Ready mix concrete', 'Unlisted item', 'ready  MIX concrete', 'Øresund glass'];
const LOCATIONS = ['Tower A', 'tower a ', 'Zone-1', 'Level 2', 'Niveau É', 'B1', '(not set)'];
const RETURNED_CODES: readonly ConsultantCode[] = ['A', 'B', 'C', 'D', 'E'];

/** The unified defaults plus two categories and one material item, as the register tests use. */
export function baseSettings(rev0 = 14, resubmission = 14): ProjectSettings {
  return {
    ...defaultProjectSettings(rev0, resubmission),
    categories: [
      { name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'STR' },
      { name: '2.01 Joinery', group: '2. Architecture', groupCode: 'A', defaultDiscipline: 'ARC' },
    ],
    materialItems: [{ name: 'Ready mix concrete', category: '1.04 Concrete Works' }],
  };
}

function datesOf(rand: Random, rejected: boolean): Partial<SubmittalRowData> {
  const plannedSubmissionDate = maybe(rand, 0.85, () => addDays(START_DAY, int(rand, -70, 45)));
  const dateSubmitted =
    rejected || (plannedSubmissionDate !== null && rand() < 0.55)
      ? addDays(plannedSubmissionDate ?? START_DAY, int(rand, -40, 3))
      : maybe(rand, 0.08, () => addDays(START_DAY, int(rand, -30, 12)));
  const returned = dateSubmitted !== null && (rejected || rand() < 0.45);
  const dateReturned = returned && dateSubmitted !== null ? addDays(dateSubmitted, int(rand, 1, 25)) : null;
  const consultantCode = rejected ? pick(rand, ['C', 'D'] as const) : returned ? pick(rand, RETURNED_CODES) : rand() < 0.05 ? 'TR' : null;
  const open = dateSubmitted !== null && dateReturned === null;
  const overdueDays = open ? (rand() < 0.6 ? int(rand, 0, 45) : 0) : rand() < 0.1 ? int(rand, 1, 9) : 0;
  return { plannedSubmissionDate, dateSubmitted, dateReturned, consultantCode, overdueDays };
}

function rowOf(rand: Random, logType: LogType, submittalRef: string, rev: number, rejected: boolean): Partial<SubmittalRowData> {
  const sd = logType !== 'MS';
  return {
    logType, submittalRef, rev, ...datesOf(rand, rejected),
    subcontractor: maybe(rand, 0.85, () => pick(rand, SUBCONTRACTORS)),
    title: maybe(rand, 0.8, () => pick(rand, TITLES)),
    ...(sd
      ? {
          category: maybe(rand, 0.85, () => pick(rand, CATEGORIES)),
          location1: maybe(rand, 0.7, () => pick(rand, LOCATIONS)),
          location2: maybe(rand, 0.5, () => pick(rand, LOCATIONS)),
          location3: maybe(rand, 0.3, () => pick(rand, LOCATIONS)),
          drawingNo: maybe(rand, 0.5, () => `DWG-${int(rand, 1, 999)}`),
          drawingTitle: maybe(rand, 0.4, () => pick(rand, TITLES)),
        }
      : { materialItem: maybe(rand, 0.9, () => pick(rand, ITEMS)), materialDescription: maybe(rand, 0.6, () => pick(rand, TITLES)) }),
  };
}

/** Ref. spellings of one submittal across its revisions: case and spaces differ, the key does not. */
const spelling = (ref: string, rev: number, n: number): string =>
  rev === 1 && n % 4 === 0 ? ref.toLowerCase() : rev === 2 && n % 3 === 0 ? ` ${ref.replace(' ', '  ')} ` : ref;

/** The unified file of one log: `refs` submittals with 1 to 3 revisions, plus one duplicate Ref.+Rev. */
export function unifiedRecords(seed: number, logType: LogType, refs = 30): FileRecord[] {
  const rand = seeded(seed);
  const sheet = `${logType} Log`;
  const records: FileRecord[] = [];
  for (let n = 1; n <= refs; n++) {
    const ref = n % 5 === 0 ? `${logType} ${String(n).padStart(3, '0')}` : `${logType}-${String(n).padStart(3, '0')}`;
    const revs = int(rand, 1, 3);
    for (let rev = 0; rev < revs; rev++) {
      records.push(record(rowOf(rand, logType, spelling(ref, rev, n), rev, rev < revs - 1 && rand() < 0.6), sheet));
    }
  }
  const twin = records[3];
  if (twin !== undefined) {
    const data = { ...twin.data, title: 'Duplicate twin', dateSubmitted: twin.data.dateSubmitted ?? '2026-10-01' };
    records.push({ ...twin, data, rowKey: rowKeyOf(data, { occurrence: 2 }) });
  }
  return records;
}

/** Old-format SD rows (ADR-0011): overdue calculated for the report day. */
export function legacyRecords(seed: number, fileId: string): FileRecord[] {
  const rand = seeded(seed);
  return Array.from({ length: 8 }, (_, i) =>
    record({ ...rowOf(rand, 'SD', `L-${String(i + 1).padStart(3, '0')}`, 0, false), source: 'LEGACY', overdueSource: 'CALCULATED', sourceFileId: fileId }),
  );
}

export interface RegisterWorld {
  readonly db: TestDatabase;
  readonly h: Harness;
  /** The three projects, in the order the reads pass them. */
  readonly projectIds: readonly string[];
  readonly settings: Map<string, ProjectSettings>;
  readonly files: Map<string, string>;
  /** The source file of a key (`<projectId>:<logType>` by default), created on first use. */
  fileOf(projectId: string, key: string, logType: LogType): Promise<string>;
  setDay(day: string): void;
  today(): string;
  /** Applies a file to a log as a sync does (as SYSTEM). */
  sync(projectId: string, logType: LogType, records: readonly FileRecord[], fileKey?: string): Promise<void>;
  close(): Promise<void>;
}

/** The project's settings from the test's map (changed between checks), the code and name from its row. */
function settingsReader(db: TestDatabase, settings: ReadonlyMap<string, ProjectSettings>) {
  const contextOf = async (id: string) => {
    const p = await db.prisma.project.findUnique({ where: { id } });
    return p === null ? null : { id: p.id, code: p.code, name: p.name, settings: settings.get(p.id) ?? baseSettings() };
  };
  return {
    get: contextOf,
    getMany: async (ids: readonly string[]) => (await Promise.all(ids.map(contextOf))).flatMap((p) => (p === null ? [] : [p])),
  };
}

/**
 * A source file of a log, within the `source_files` constraints: one ACTIVE unified file per project and log type
 * (`source_files_one_active_unified`); the legacy file beside it (key `...:legacy`) is a LEGACY file from a legacy upload
 * (`source_files_legacy_is_upload`). No SharePoint item, no missing time, no Dashboard figures (the other checks).
 */
function newFile(db: TestDatabase, projectId: string, logType: LogType, legacy: boolean): Promise<{ id: string }> {
  if (!legacy) return createSourceFile(db.prisma, projectId, logType);
  return db.prisma.sourceFile.create({
    data: {
      projectId, logType, source: 'LEGACY', origin: 'LEGACY_UPLOAD', status: 'ACTIVE',
      path: `/uploads/${logType}-legacy.xlsx`, fileName: `${logType}-legacy.xlsx`, lastModifiedAt: new Date('2026-10-19T08:00:00Z'),
    },
    select: { id: true },
  });
}

/**
 * `reporting`'s projects with the same settings (ADR-0030: the stored digest is built with the settings `submittals` reads,
 * the results with those `reporting` reads; both come from `projects` in the app). ACTIVE projects by code, as the adapter.
 */
function reportingDirectory(db: TestDatabase, settings: ReadonlyMap<string, ProjectSettings>): ProjectDirectory {
  const reportOf = (p: { id: string; code: string; name: string; status: ReportProject['status'] }): ReportProject => ({
    id: p.id, code: p.code, name: p.name, status: p.status, settings: settings.get(p.id) ?? baseSettings(),
  });
  return {
    find: async (id) => {
      const p = await db.prisma.project.findUnique({ where: { id } });
      return p === null ? null : reportOf(p);
    },
    listActive: async () =>
      (await db.prisma.project.findMany({ where: { status: 'ACTIVE' } })).map(reportOf).sort((a, b) => a.code.localeCompare(b.code)),
  };
}

export async function startRegisterWorld(): Promise<RegisterWorld> {
  const db = await startTestDatabase();
  let day = START_DAY;
  const clock: Clock = { now: () => new Date(), today: () => day };
  const settings = new Map<string, ProjectSettings>();
  const [reader, directory] = [settingsReader(db, settings), reportingDirectory(db, settings)];
  const h = await startHarness(db.url, db.prisma, {
    configure: (b) =>
      b.overrideProvider(PROJECT_SETTINGS_READER).useValue(reader).overrideProvider(PROJECT_DIRECTORY).useValue(directory).overrideProvider(CLOCK).useValue(clock),
  });
  const others = [await createProject(db.prisma), await createProject(db.prisma)];
  const projectIds = [h.projectId, ...others.map((p) => p.id)];
  projectIds.forEach((id, i) => settings.set(id, baseSettings(14 + i * 7, 14)));
  const files = new Map<string, string>([[`${h.projectId}:SD`, h.fileId]]);
  const fileOf = async (projectId: string, key: string, logType: LogType) => {
    const id = files.get(key) ?? (await newFile(db, projectId, logType, key.endsWith(':legacy'))).id;
    files.set(key, id);
    return id;
  };
  return {
    db, h, projectIds, settings, files, fileOf,
    setDay: (next) => void (day = next),
    today: () => day,
    async sync(projectId, logType, records, fileKey = `${projectId}:${logType}`) {
      const sourceFileId = await fileOf(projectId, fileKey, logType);
      const source = records[0]?.data.source ?? 'UNIFIED';
      const input = { projectId, logType, source, sourceFileId, syncRunId: crypto.randomUUID(), records: [...records] };
      await actorContext.runAsSystem(() => h.app.get(SubmittalLog).applySync(input));
    },
    async close() {
      await h.close();
      await db.stop();
    },
  };
}

/** Every log of every project from the generator, legacy SD rows (retired in the first two projects), as the sync writes them. */
export async function seedWorld(world: RegisterWorld): Promise<void> {
  for (const [p, projectId] of world.projectIds.entries()) {
    for (const [t, logType] of (['SD', 'MS', 'AB'] as const).entries()) await world.sync(projectId, logType, unifiedRecords(100 * p + t + 1, logType));
    const legacyKey = `${projectId}:SD:legacy`;
    const fileId = await world.fileOf(projectId, legacyKey, 'SD');
    await world.sync(projectId, 'SD', legacyRecords(900 + p, fileId), legacyKey);
    if (p < 2) await actorContext.runAsSystem(() => world.h.app.get(SubmittalLog).retireLegacyRows(projectId, 'SD', crypto.randomUUID()));
  }
}
