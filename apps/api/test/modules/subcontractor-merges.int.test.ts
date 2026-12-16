import {
  FilterOptionsSchema,
  KpiSummarySchema,
  MonthEndSnapshotSchema,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorMergeListSchema,
  SubcontractorMergeSchema,
  SubcontractorProfileSchema,
  SubmittalPageSchema,
  type ProblemDetails,
} from '@innovo/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { PROJECT_SETTINGS_READER } from '../../src/modules/submittals/application/ports';
import { ProjectSettingsAdapter } from '../../src/modules/submittals/infrastructure/project-settings.adapter';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { seedTemplate } from '../dbtests/import-support';
import { record, startHarness, type Client, type Harness, type Reply } from '../submittals/support';

const REASON = 'Same trade licence';
const MONTH = '2026-09';
const codeOf = (reply: Reply): string => (reply.body as ProblemDetails).code;

/**
 * ADR-0015 A2 over the whole app and real PostgreSQL, with the real rule settings (the merged names come from the
 * table): one merge changes every live figure, filter and list of the projects, never the rows nor a frozen month.
 */
describe('merged subcontractor names (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let admin: Client;
  let mergeId = '';

  const json = async (client: Client, path: string) => {
    const reply = await client.get(path);
    expect(reply.status, path).toBe(200);
    return reply.body;
  };
  const names = async (client = admin) =>
    SubcontractorDirectorySchema.parse(await json(client, '/portfolio/subcontractors')).items.map((s) => [s.name, s.total]);
  const frozenNames = async () => {
    const reply = await json(admin, `/projects/${h.projectId}/snapshots/${MONTH}?logType=SD`);
    return MonthEndSnapshotSchema.parse(reply).subcontractors.map((s) => s.name).sort();
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma, {
      configure: (builder) => builder.overrideProvider(PROJECT_SETTINGS_READER).useClass(ProjectSettingsAdapter),
    });
    admin = h.admin;
    await seedTemplate(db.prisma);
    const { id: templateVersionId } = await db.prisma.templateVersion.findFirstOrThrow();
    await db.prisma.project.update({ where: { id: h.projectId }, data: { templateVersionId } });
    const sent = { dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' };
    await asSystem(h.app.get(SubmittalLog)).applySync({
      projectId: h.projectId, logType: 'SD', source: 'UNIFIED', sourceFileId: h.fileId, syncRunId: crypto.randomUUID(),
      records: [
        record({ submittalRef: 'SD-1', consultantCode: 'A', subcontractor: 'Gulf Steel LLC', ...sent }),
        record({ submittalRef: 'SD-2', consultantCode: 'C', subcontractor: 'Gulf Stl', ...sent }),
        record({ submittalRef: 'SD-3', consultantCode: 'A', subcontractor: 'Gulf Stl', ...sent }),
        record({ submittalRef: 'SD-4', consultantCode: 'A', subcontractor: 'Beta', ...sent }),
      ],
    });
    const closed = await admin.post(`/projects/${h.projectId}/snapshots/${MONTH}/close`);
    if (closed.status >= 300) throw new TypeError(`close failed: ${closed.status} ${JSON.stringify(closed.body)}`);
  }, 240_000);
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('only admins merge; the same name and a blank reason are refused', async () => {
    const body = { from: 'Gulf Stl', into: 'Gulf Steel LLC', reason: REASON };
    for (const role of ['TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'] as const) {
      const { client } = await h.user(role);
      expect(codeOf(await client.post('/subcontractor-merges', body)), role).toBe('FORBIDDEN');
      expect((await client.get('/subcontractor-merges')).status, role).toBe(403);
    }
    expect((await admin.post('/subcontractor-merges', { ...body, reason: ' ' })).status).toBe(400);
    expect((await admin.post('/subcontractor-merges', { ...body, from: 'GULF STEEL' })).status).toBe(400);
    expect(await names()).toEqual([['Gulf Stl', 2], ['Beta', 1], ['Gulf Steel LLC', 1]]);
  });

  it('a merge reaches the directory, the page, the KPIs, the filter values, the register and the export', async () => {
    const reply = await admin.post('/subcontractor-merges', { from: 'Gulf Stl', into: 'Gulf Steel LLC', reason: REASON });
    expect(reply.status).toBe(201);
    const merge = SubcontractorMergeSchema.parse(reply.body);
    mergeId = merge.id;
    expect(SubcontractorMergeListSchema.parse(await json(admin, '/subcontractor-merges')).items).toEqual([merge]);

    // A member who is no admin reads the same merged figures (row-level security lets every signed-in user read them).
    const { client: engineer } = await h.user('ENGINEER');
    for (const client of [admin, engineer]) expect(await names(client)).toEqual([['Gulf Steel LLC', 3], ['Beta', 1]]);
    const profile = SubcontractorProfileSchema.parse(await json(engineer, '/portfolio/subcontractors/gulfstl'));
    expect(profile).toMatchObject({ key: 'gulfsteel', name: 'Gulf Steel LLC', totals: { total: 3, approved: 2 } });
    expect(SubcontractorLogsSchema.parse(await json(engineer, '/portfolio/subcontractors/gulfstl/logs')).logs[0]?.tiles.total).toBe(3);

    const kpis = KpiSummarySchema.parse(await json(engineer, `/projects/${h.projectId}/kpis?subcontractor=gulfstl`));
    expect(kpis.tiles.total).toBe(3);
    const options = FilterOptionsSchema.parse(await json(engineer, `/projects/${h.projectId}/filter-options?logType=SD`));
    expect(options.subcontractors).toEqual(['Beta', 'Gulf Steel LLC']);
    const filter = `subcontractor=${encodeURIComponent('Gulf Steel LLC')}`;
    for (const path of [`/projects/${h.projectId}/submittals?${filter}`, `/portfolio/submittals?${filter}`]) {
      const page = SubmittalPageSchema.parse(await json(engineer, path));
      expect(page.items.map((r) => r.subcontractor).sort(), path).toEqual(['Gulf Steel LLC', 'Gulf Stl', 'Gulf Stl']);
    }
    expect((await engineer.get(`/projects/${h.projectId}/exports/submittals?${filter}`)).status).toBe(200);
  });

  it('leaves the closed month as it was frozen', async () => {
    expect(await frozenNames()).toEqual(['Beta', 'Gulf Steel LLC', 'Gulf Stl']);
  });

  it('refuses a chain and a cycle; of two opposite merges at the same moment only one is stored', async () => {
    for (const [from, into] of [['Gulf Steel', 'Gulf Stl'], ['Gulf Steel', 'Beta'], ['Beta', 'Gulf Stl']])
      expect(codeOf(await admin.post('/subcontractor-merges', { from, into, reason: REASON })), `${from} -> ${into}`).toBe('CONFLICT');
    const both = await Promise.all([
      admin.post('/subcontractor-merges', { from: 'Delta', into: 'Omega', reason: REASON }),
      admin.post('/subcontractor-merges', { from: 'Omega', into: 'Delta', reason: REASON }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('undo gives the old figures back; who, when and why stay in the audit log', async () => {
    expect((await admin.post(`/subcontractor-merges/${mergeId}/undo`, { reason: 'Two firms after all' })).status).toBe(204);
    expect(await names()).toEqual([['Gulf Stl', 2], ['Beta', 1], ['Gulf Steel LLC', 1]]);
    for (const id of [mergeId, 'not-a-uuid'])
      expect(codeOf(await admin.post(`/subcontractor-merges/${id}/undo`, { reason: REASON })), id).toBe('NOT_FOUND');
    const audit = await db.prisma.auditLog.findMany({ where: { entityId: mergeId }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => [a.action, a.reason])).toEqual([
      ['subcontractor.merged', REASON],
      ['subcontractor.merge_undone', 'Two firms after all'],
    ]);
    expect(audit[1]?.before).toMatchObject({ fromKey: 'gulfstl', toKey: 'gulfsteel', reason: REASON });
  });
});
