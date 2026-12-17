import { CorrectionPageSchema } from '@innovo/contracts';
import { workbookSheets } from '@innovo/importer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { createProject, createSourceFile } from '../db/factories';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from './support';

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
    expect((await correct(h.projectId, 'SD-100', 'remarks')).status).toBe(201);
    expect((await correct(h.projectId, 'SD-100', 'subcontractor')).status).toBe(201);
    expect((await correct(other.id, 'SD-200', 'remarks')).status).toBe(201);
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
    for (const path of ['/portfolio/corrections', '/portfolio/exports/corrections', `/projects/${h.projectId}/exports/corrections`])
      expect((await engineer.get(`${path}?status=CONFLICT`)).body, path).toMatchObject({ code: 'FORBIDDEN' });
    expect((await engineer.get(`/projects/${other.id}/exports/corrections`)).status).toBe(404);
  });

  it('exports every match as one sheet', async () => {
    const rowsOf = async (path: string) => {
      const reply = await tm.get(path);
      expect(reply.status).toBe(200);
      expect(String(reply.headers['content-disposition'])).toContain('corrections.xlsx');
      return workbookSheets(reply.bytes, '').map((s) => [s.name, s.rows - 1]);
    };
    expect(await rowsOf('/portfolio/exports/corrections?status=ACTIVE')).toEqual([['Corrections', 3]]);
    expect(await rowsOf(`/projects/${h.projectId}/exports/corrections?status=ACTIVE`)).toEqual([['Corrections', 2]]);
  });

  it('a row that left the Excel has no sheet and row any more', async () => {
    await db.prisma.submittalRow.updateMany({ where: { submittalRef: 'SD-200' }, data: { removedAt: new Date() } });
    expect((await list(tm, `?projectIds=${other.id}`)).items[0]).toMatchObject({ sheet: null, rowNumber: null });
  });
});
