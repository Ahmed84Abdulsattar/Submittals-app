import {
  FilterOptionsSchema,
  RevisionHistorySchema,
  SubmittalPageSchema,
  SubmittalSchema,
  type LogType,
} from '@innovo/contracts';
import { workbookSheets } from '@innovo/importer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog, SubmittalReports } from '../../src/modules/submittals';
import { createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';
import { asSystem } from '../db/system-actor';

/** Register, row detail, history, export and the sync write path (SubmittalLog) against real PostgreSQL. */
describe('submittals register (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let viewer: Client;
  let log: SubmittalLog;
  let msFileId = '';
  const base = () => `/projects/${h.projectId}`;

  const apply = (records: ReturnType<typeof record>[], logType: LogType = 'SD', fileId = h.fileId) =>
    log.applySync({ projectId: h.projectId, logType, source: 'UNIFIED', sourceFileId: fileId, syncRunId: crypto.randomUUID(), records });

  const sdRecords = () => [
    record({ submittalRef: 'SD-001', rev: 0, dateSubmitted: '2026-08-01', consultantCode: 'C', subcontractor: 'Alpha Co', category: '1.04 Concrete Works', location2: 'Tower A' }),
    record({ submittalRef: 'SD-001', rev: 1, dateSubmitted: '2026-09-10', overdueDays: 4, subcontractor: 'Alpha Co', category: '1.04 Concrete Works', location2: 'Tower A' }),
    record({ submittalRef: 'SD-002', plannedSubmissionDate: '2026-09-20', subcontractor: 'Beta' }),
    record({ submittalRef: 'SD-003', dateSubmitted: '2026-09-25', consultantCode: 'B', dateReturned: '2026-10-05', title: 'Slab reinforcement', category: '2.01 Joinery' }),
    record({ submittalRef: 'SD-004' }),
  ];
  const msRecords = () => [
    record({ logType: 'MS', submittalRef: 'MS-001', materialItem: 'Ready mix concrete', dateSubmitted: '2026-09-02' }, 'MS Log'),
  ];

  const list = async (query = '') => {
    const reply = await viewer.get(`${base()}/submittals?pageSize=200${query}`);
    expect(reply.status).toBe(200);
    return SubmittalPageSchema.parse(reply.body);
  };
  const refs = async (query = '') => (await list(query)).items.map((s) => `${s.submittalRef}#${s.rev}`);

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    viewer = (await h.user('VIEWER')).client;
    log = asSystem(h.app.get(SubmittalLog));
    msFileId = (await createSourceFile(db.prisma, h.projectId, 'MS')).id;
    await apply(sdRecords());
    await apply(msRecords(), 'MS', msFileId);
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('reports what a sync did, idempotently on the upsert key', async () => {
    const again = await apply(sdRecords());
    expect(again).toMatchObject({ added: 0, changed: 0, unchanged: 5, removed: 0 });
    const changed = await apply([...sdRecords().slice(0, 4), record({ submittalRef: 'SD-004', remarks: 'now filled' })]);
    expect(changed).toMatchObject({ added: 0, changed: 1, removed: 0 });
    await apply(sdRecords());
  });

  it('shows the latest Shop Drawing rows by default (one log at a time, D40), with calculated fields', async () => {
    const page = await list();
    expect(page).toMatchObject({ page: 1, pageSize: 200, total: 4, totalPages: 1 });
    expect(await refs()).toEqual(['SD-001#1', 'SD-002#0', 'SD-003#0', 'SD-004#0']);
    expect(await refs('&logType=MS')).toEqual(['MS-001#0']);
    const row = page.items.find((s) => s.submittalRef === 'SD-003');
    expect(row).toMatchObject({ status: 'B', revisionState: 'L', reviewPeriodDays: 14, overdueSource: 'EXCEL', discipline: 'ARC', source: 'UNIFIED', correctedInApp: false });
    expect(page.items.find((s) => s.submittalRef === 'SD-001')?.overdueDays).toBe(4);
    const ms = (await list('&logType=MS')).items[0];
    expect(ms).toMatchObject({ logType: 'MS', group: '1. Structure', discipline: 'STU', status: 'UR' }); // STR is a variant (D48)
    expect(page.items.every((s) => s.logType === 'SD')).toBe(true);
    expect(page.items.find((s) => s.submittalRef === 'SD-004')?.status).toBeNull();
  });

  it('keeps the computed columns on the row equal to the rules (revision state, status, discipline, group)', async () => {
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId: h.projectId }, orderBy: [{ submittalRef: 'asc' }, { rev: 'asc' }] });
    expect(rows.map((r) => [r.submittalRef, r.rev, r.revisionState, r.status, r.discipline])).toEqual([
      ['MS-001', 0, 'L', 'UR', 'STU'],
      ['SD-001', 0, 'S', 'C', 'STU'],
      ['SD-001', 1, 'L', 'UR', 'STU'],
      ['SD-002', 0, 'L', 'NS', 'OT'],
      ['SD-003', 0, 'L', 'B', 'ARC'],
      ['SD-004', 0, 'L', null, 'OT'],
    ]);
  });

  it('returns every revision on request and paginates', async () => {
    expect(await refs('&revisionState=L,S,X')).toHaveLength(5);
    expect(await refs('&revisionState=S')).toEqual(['SD-001#0']);
    const page = SubmittalPageSchema.parse((await viewer.get(`${base()}/submittals?pageSize=3&page=2`)).body);
    expect(page).toMatchObject({ page: 2, pageSize: 3, total: 4, totalPages: 2 });
    expect(page.items).toHaveLength(1);
    const past = SubmittalPageSchema.parse((await viewer.get(`${base()}/submittals?pageSize=2&page=9`)).body);
    expect(past.items).toEqual([]);
  });

  it('filters by status, subcontractor, overdue, text, location and date range (D5)', async () => {
    expect(await refs('&status=UR')).toEqual(['SD-001#1']);
    expect(await refs('&logType=MS&status=UR')).toEqual(['MS-001#0']);
    expect(await refs('&subcontractor=ALPHA%20CO')).toEqual(['SD-001#1']);
    expect(await refs('&overdue=true')).toEqual(['SD-001#1']);
    expect(await refs('&lateVsPlan=true')).toEqual(['SD-002#0']);
    expect((await viewer.get(`${base()}/submittals?lookAhead=SUBMIT_14`)).status).toBe(200);
    expect((await viewer.get(`${base()}/submittals?lookAhead=SOON`)).status).toBe(400);
    expect(await refs('&q=SLAB%20REINF')).toEqual(['SD-003#0']);
    expect(await refs('&location2=tower%20a')).toEqual(['SD-001#1']);
    expect(await refs('&logType=AB&location2=Tower%20A')).toEqual([]);
    expect(await refs('&from=2026-09-15&to=2026-09-30')).toEqual(['SD-002#0', 'SD-003#0']);
    expect(await refs('&from=2099-01-01')).toEqual([]);
  });

  it('sorts with empty values last and refuses bad queries with 400 VALIDATION_FAILED', async () => {
    const sorted = (await list('&revisionState=L,S&sort=-dateSubmitted')).items.map((s) => s.dateSubmitted);
    expect(sorted.at(-1)).toBeNull();
    expect(sorted[0]).toBe('2026-09-25');
    for (const query of ['&logType=MS&location2=Tower%20A', '&logType=SD,MS', '&colour=red', '&from=2026-12-31&to=2026-01-01'])
      expect((await viewer.get(`${base()}/submittals?${query.slice(1)}`)).body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('reads one row and its revision history, oldest first; unknown ids are 404', async () => {
    const rows = (await list('&revisionState=L,S')).items;
    const superseded = rows.find((s) => s.revisionState === 'S');
    const detail = SubmittalSchema.parse((await viewer.get(`${base()}/submittals/${superseded?.id}`)).body);
    expect(detail.submittalRef).toBe('SD-001');
    const history = RevisionHistorySchema.parse((await viewer.get(`${base()}/submittals/${detail.id}/revisions`)).body);
    expect(history.items.map((s) => [s.rev, s.revisionState])).toEqual([[0, 'S'], [1, 'L']]);
    for (const id of ['nope', crypto.randomUUID()]) {
      expect((await viewer.get(`${base()}/submittals/${id}`)).body).toMatchObject({ code: 'NOT_FOUND' });
      expect((await viewer.get(`${base()}/submittals/${id}/revisions`)).status).toBe(404);
    }
  });

  it('has no route to create a row or a revision, or to patch a row (404)', async () => {
    const id = (await list()).items[0]?.id ?? '';
    for (const [method, url] of [['post', `${base()}/submittals`], ['post', `${base()}/submittals/${id}/revisions`]] as const)
      expect((await h.admin.send(method, url, {})).status, url).toBe(404);
  });

  it('exports the register with the same filters as an .xlsx attachment', async () => {
    const reply = await viewer.get(`${base()}/exports/submittals?status=B`);
    expect(reply.status).toBe(200);
    expect(reply.bytes.subarray(0, 2).toString()).toBe('PK');
    expect(reply.headers['x-content-type-options']).toBe('nosniff');
    expect(String(reply.headers['content-disposition'])).toMatch(/^attachment; filename="i\d+-register\.xlsx"/);
    expect((await viewer.get(`${base()}/exports/submittals?colour=red`)).status).toBe(400);
  });

  it('soft-removes rows that leave the file, hides them, and brings them back with their history', async () => {
    const removed = await apply(sdRecords().filter((r) => r.data.submittalRef !== 'SD-004'));
    expect(removed).toMatchObject({ removed: 1, changed: 0 });
    expect(await refs()).not.toContain('SD-004#0');
    expect(await refs('&includeRemoved=true')).toContain('SD-004#0');
    expect((await list('&includeRemoved=true')).items.find((s) => s.submittalRef === 'SD-004')?.removedFromSource).toBe(true);
    const back = await apply(sdRecords());
    expect(back).toMatchObject({ removed: 0, changed: 1 });
    expect(await refs()).toContain('SD-004#0');
  });

  it('retires live legacy rows on a confirmed switch: hidden by default, kept as history, never counted', async () => {
    const legacyFile = await db.prisma.sourceFile.create({
      data: { projectId: h.projectId, logType: 'SD', source: 'LEGACY', origin: 'LEGACY_UPLOAD', path: '/legacy/sd.xlsx', fileName: 'legacy-sd.xlsx', lastModifiedAt: new Date(), status: 'ACTIVE' },
    });
    const legacy = record({ submittalRef: 'SD-900', source: 'LEGACY', sourceFileId: legacyFile.id, overdueSource: 'CALCULATED', dateSubmitted: '2026-05-01', consultantCode: 'A' });
    const synced = await log.applySync({ projectId: h.projectId, logType: 'SD', source: 'LEGACY', sourceFileId: legacyFile.id, syncRunId: crypto.randomUUID(), records: [legacy] });
    expect(synced.added).toBe(1);
    expect(await refs()).toContain('SD-900#0');
    expect(await log.retireLegacyRows(h.projectId, 'SD', crypto.randomUUID())).toBe(1);
    expect(await refs()).not.toContain('SD-900#0');
    const withHistory = (await list('&includeRetired=true')).items.find((s) => s.submittalRef === 'SD-900');
    expect(withHistory).toMatchObject({ retired: true, source: 'LEGACY', overdueSource: 'CALCULATED' });
    const view = await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM v_submittal_effective WHERE submittal_ref = 'SD-900'`);
    expect(Number(view[0]?.n)).toBe(0);
  });

  it('serves the distinct filter values, locations from Shop Drawings only', async () => {
    const options = FilterOptionsSchema.parse((await viewer.get(`${base()}/filter-options`)).body);
    expect(options).toMatchObject({
      subcontractors: ['Alpha Co', 'Beta'],
      location1: [],
      location2: ['Tower A'],
      categories: expect.arrayContaining(['1.04 Concrete Works', '2.01 Joinery']),
      disciplines: ['ARC', 'OT', 'STU'], // canonical codes only (D48): an unknown category counts as Others
      groups: expect.arrayContaining(['1. Structure']),
    });
  });

  it('lists the portfolio register across visible projects, narrowed by projectIds', async () => {
    const page = SubmittalPageSchema.parse((await viewer.get('/portfolio/submittals?pageSize=200')).body);
    expect(page.items.every((s) => s.projectId === h.projectId)).toBe(true);
    expect(page.total).toBeGreaterThanOrEqual(4);
    expect(page.items.every((s) => s.logType === 'SD')).toBe(true);
    const none = SubmittalPageSchema.parse((await viewer.get(`/portfolio/submittals?projectIds=${crypto.randomUUID()}`)).body);
    expect(none.total).toBe(0);
    const some = SubmittalPageSchema.parse((await viewer.get(`/portfolio/submittals?projectIds=${h.projectId}&status=B`)).body);
    expect(some.items.map((s) => s.submittalRef)).toEqual(['SD-003']);
  });

  it('gives reporting the stored rows with corrections, and the latest rows as of a date', async () => {
    const reports = asSystem(h.app.get(SubmittalReports));
    const { rows, corrections } = await reports.loadProjectRows(h.projectId);
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.every((r) => r.rowKey.length > 0)).toBe(true);
    expect(corrections).toEqual([]);
    const latest = await reports.presentLatestRows(h.projectId, 'SD', '2026-09-30');
    expect(latest.every((s) => s.revisionState === 'L' && s.logType === 'SD' && !s.retired)).toBe(true);
    expect(latest.find((s) => s.submittalRef === 'SD-001')?.daysUnderReview).toBe(20);
  });

  it('keeps the logs apart (D40): As Built rows are their own register, export and filter values (D41)', async () => {
    const abFileId = (await createSourceFile(db.prisma, h.projectId, 'AB')).id;
    await apply(
      [
        record({ logType: 'AB', submittalRef: 'SD-001', dateSubmitted: '2026-09-01', consultantCode: 'A', dateReturned: '2026-09-15', subcontractor: 'ALPHA CO.', location1: 'Podium', category: '1.04 Concrete Works' }, 'AB Log'),
        record({ logType: 'AB', submittalRef: 'AB-002', plannedSubmissionDate: '2026-11-01', subcontractor: 'Gamma' }, 'AB Log'),
      ],
      'AB',
      abFileId,
    );
    const ab = await list('&logType=AB');
    expect(ab.items.map((s) => [s.logType, s.submittalRef, s.revisionState])).toEqual([
      ['AB', 'AB-002', 'L'],
      ['AB', 'SD-001', 'L'],
    ]);
    expect(ab.items.find((s) => s.submittalRef === 'SD-001')).toMatchObject({ status: 'A', location1: 'Podium', discipline: 'STU', clearCopyFlag: false });
    expect(await refs()).toContain('SD-001#1');
    expect(await refs('&logType=AB&subcontractor=alpha%20co')).toEqual(['SD-001#0']);
    expect(await refs('&logType=AB&location1=podium')).toEqual(['SD-001#0']);

    const options = FilterOptionsSchema.parse((await viewer.get(`${base()}/filter-options?logType=AB`)).body);
    expect(options).toMatchObject({ subcontractors: ['ALPHA CO.', 'Gamma'], location1: ['Podium'] });
    const ms = FilterOptionsSchema.parse((await viewer.get(`${base()}/filter-options?logType=MS`)).body);
    expect(ms).toMatchObject({ subcontractors: [], location1: [], location2: [] });

    const exported = await viewer.get(`${base()}/exports/submittals?logType=AB`);
    expect(exported.status).toBe(200);
    expect(workbookSheets(exported.bytes, 'AB Log').map((sheet) => [sheet.name, sheet.rows])).toEqual([['AB Log', 3]]);
    const portfolio = SubmittalPageSchema.parse((await viewer.get(`/portfolio/submittals?logType=AB&projectIds=${h.projectId}`)).body);
    expect(portfolio.total).toBe(2);
    for (const query of ['logType=SD,AB', 'logType=SD&logType=AB', 'logType=AB&logType=AB'])
      expect((await viewer.get(`${base()}/submittals?${query}`)).status, query).toBe(400);
    expect((await viewer.get(`${base()}/filter-options?logType=SD,MS`)).status).toBe(400);
  });

  it('answers 404 for an unknown project', async () => {
    expect((await viewer.get(`/projects/${crypto.randomUUID()}/submittals`)).status).toBe(404);
  });
});
