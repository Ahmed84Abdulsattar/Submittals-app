import { CorrectionPageSchema, correctionExportFileName } from '@innovo/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { createProject, createSourceFile } from '../db/factories';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';
import { exportSheets, metaOf, sheetCounts } from '../support/export-sheets';

const DAY_MS = 86_400_000;
const REASON = 'The consultant stamp was read from the wrong transmittal.';

/** The Corrections page: the list across projects, its paging and the .xlsx exports, for the projects the caller may see. */
describe('corrections across projects (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let tm: Client;
  let engineer: Client;
  let other: { id: string };

  const list = async (client: Client, query = '') => CorrectionPageSchema.parse((await client.get(`/portfolio/corrections${query}`)).body);
  const correct = async (projectId: string, submittalRef: string, field: string) => {
    const row = await db.prisma.submittalRow.findFirstOrThrow({ where: { projectId, submittalRef } });
    return tm.post(`/projects/${projectId}/submittals/${row.id}/corrections`, { field, value: 'x', reason: REASON });
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    const manager = await h.user('TECHNICAL_MANAGER');
    tm = manager.client;
    engineer = (await h.user('ENGINEER')).client;
    other = await createProject(db.prisma, { status: 'ACTIVE' });
    await db.prisma.projectMember.create({ data: { projectId: other.id, userId: manager.id } });
    const file = await createSourceFile(db.prisma, other.id, 'SD');
    const log = asSystem(h.app.get(SubmittalLog));
    const sync = (projectId: string, sourceFileId: string, submittalRef: string) =>
      log.applySync({
        projectId, logType: 'SD', source: 'UNIFIED', sourceFileId, syncRunId: crypto.randomUUID(),
        records: [record({ submittalRef, dateSubmitted: '2026-09-01' })],
      });
    await sync(h.projectId, h.fileId, 'SD-100');
    await sync(other.id, file.id, 'SD-200');
    const setup = [[h.projectId, 'SD-100', 'remarks'], [h.projectId, 'SD-100', 'subcontractor'], [other.id, 'SD-200', 'remarks']];
    for (const [projectId = '', ref = '', field = ''] of setup) {
      const created = await correct(projectId, ref, field);
      if (created.status !== 201) throw new Error(`setup: correcting ${field} on ${ref} answered ${created.status}`);
    }
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('lists the corrections of every visible project, newest first, with the sheet and row', async () => {
    const all = await list(tm, '?status=ACTIVE');
    expect(all.items.map((c) => c.rowIdentity.submittalRef)).toEqual(['SD-200', 'SD-100', 'SD-100']);
    const stored = await db.prisma.submittalRow.findFirstOrThrow({ where: { submittalRef: 'SD-200' } });
    expect(all.items[0]).toMatchObject({ projectId: other.id, sheet: stored.sheet, rowNumber: stored.rowNumber });
    expect(await list(tm, '?status=ACTIVE&page=2&pageSize=2')).toMatchObject({ total: 3, totalPages: 2, items: [{ field: 'remarks' }] });
    expect((await list(tm, `?projectIds=${other.id}`)).total).toBe(1);
  });

  it('keeps a member to their own projects, and the conflicts to the Technical Manager', async () => {
    expect((await list(engineer)).items.every((c) => c.projectId === h.projectId)).toBe(true);
    expect((await list(engineer, `?projectIds=${other.id}`)).total).toBe(0);
    for (const path of ['/portfolio/corrections', `/projects/${h.projectId}/exports/corrections`])
      expect((await engineer.get(`${path}?status=CONFLICT`)).body, path).toMatchObject({ code: 'FORBIDDEN' });
    expect((await engineer.get(`/projects/${other.id}/exports/corrections`)).status).toBe(404);
  });

  it('exports every match of one project as one sheet, the whole project or whole months (ADR-0031)', async () => {
    const code = (await db.prisma.project.findUniqueOrThrow({ where: { id: h.projectId } })).code;
    const base = `/projects/${h.projectId}/exports/corrections?status=ACTIVE`;
    const rowsOf = async (query: string, fileName: string) => {
      const reply = await tm.get(`${base}${query}`);
      expect(reply.status, query).toBe(200);
      expect(String(reply.headers['content-disposition'])).toContain(`filename="${fileName}"`);
      return sheetCounts(reply.bytes);
    };
    // The corrections were made now: the months around today (in any business time zone) hold them, an old month none.
    const monthOf = (shiftMs: number) => new Date(Date.now() + shiftMs).toISOString().slice(0, 7);
    const around = { fromMonth: monthOf(-DAY_MS), toMonth: monthOf(DAY_MS) };
    const named = correctionExportFileName(code, undefined, around);
    expect(await rowsOf('', `${code}-corrections-all.xlsx`)).toEqual([['Corrections', 2]]);
    const [sheet] = await exportSheets((await tm.get(base)).bytes);
    expect(sheet?.title).toBe(`${code} · Corrections`);
    expect(sheet === undefined ? null : [metaOf(sheet, 'Period'), metaOf(sheet, 'Filters applied')]).toEqual(['Whole project', 'State: In force']);
    expect(await rowsOf(`&fromMonth=${around.fromMonth}&toMonth=${around.toMonth}`, named)).toEqual([['Corrections', 2]]);
    expect(await rowsOf('&fromMonth=2020-01&toMonth=2020-03', `${code}-corrections-2020-01_to_2020-03.xlsx`)).toEqual([['Corrections', 0]]);
    for (const query of ['&fromMonth=2026-03', '&fromMonth=2026-03&toMonth=2026-01', '&projectIds=x'])
      expect((await tm.get(`${base}${query}`)).status, query).toBe(400);
    expect((await tm.get(`/portfolio/exports/corrections?status=ACTIVE`)).status).toBe(404);
  });

  it('a row that left the Excel has no sheet and row any more', async () => {
    await db.prisma.submittalRow.updateMany({ where: { submittalRef: 'SD-200' }, data: { removedAt: new Date() } });
    expect((await list(tm, `?projectIds=${other.id}`)).items[0]).toMatchObject({ sheet: null, rowNumber: null });
  });
});
