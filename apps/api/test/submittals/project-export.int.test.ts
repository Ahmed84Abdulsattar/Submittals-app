import type { LogType } from '@innovo/contracts';
import type { SubmittalRowData } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { actorContext } from '../../src/platform/actor-context';
import { createProject, createSourceFile } from '../db/factories';
import { columnOf, exportSheets, hasCell, metaOf, type ExportSheet } from '../support/export-sheets';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { Client, record, startHarness, type Harness } from './support';

/** Sheet name and data rows (title block and header excluded) of an exported workbook. */
const sheetsOf = (sheets: readonly ExportSheet[]): [string, number][] => sheets.map((s) => [s.name, s.rows.length]);
const hasText = (sheets: readonly ExportSheet[], text: string): boolean => hasCell(sheets, text);

/**
 * GET /api/projects/{id}/exports/submittals (ADR-0031): one project, one log type, the list filters, and the whole project
 * or whole months (first to last day, Date Submitted or Planned Submission Date for NS rows). There is no portfolio export.
 */
describe('project register export (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let viewer: Client;
  let other: { id: string; code: string };
  let code = '';
  const base = () => `/projects/${h.projectId}/exports/submittals`;

  const apply = async (projectId: string, logType: LogType, rows: Partial<SubmittalRowData>[]) => {
    // The harness project already has its active SD file.
    const file = projectId === h.projectId && logType === 'SD' ? { id: h.fileId } : await createSourceFile(db.prisma, projectId, logType);
    const records = rows.map((row) => (logType === 'MS' ? record({ logType, ...row }, 'MS Log') : record(row)));
    const sync = { projectId, logType, source: 'UNIFIED' as const, sourceFileId: file.id, syncRunId: crypto.randomUUID(), records };
    // A sync writes as the system (row-level security, ADR-0019).
    await actorContext.runAsSystem(() => h.app.get(SubmittalLog).applySync(sync));
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    viewer = (await h.user('VIEWER')).client;
    code = (await db.prisma.project.findUniqueOrThrow({ where: { id: h.projectId } })).code;
    other = await createProject(db.prisma, { status: 'ACTIVE' });
    await apply(h.projectId, 'SD', [
      { submittalRef: 'SD-DEC', dateSubmitted: '2025-12-31' },
      { submittalRef: 'SD-JAN', dateSubmitted: '2026-01-01' },
      { submittalRef: 'SD-NS-FEB', plannedSubmissionDate: '2026-02-15' },
      { submittalRef: 'SD-MAR', dateSubmitted: '2026-03-31' },
      { submittalRef: 'SD-APR', dateSubmitted: '2026-04-01' },
    ]);
    await apply(h.projectId, 'MS', [{ submittalRef: 'MS-001', dateSubmitted: '2026-02-02' }]);
    await apply(other.id, 'SD', [{ submittalRef: 'SD-900', dateSubmitted: '2026-02-02' }]);
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  const exported = async (query: string, fileName: string) => {
    const reply = await viewer.get(`${base()}${query}`);
    expect(reply.status, query).toBe(200);
    expect(reply.bytes.subarray(0, 2).toString()).toBe('PK');
    expect(String(reply.headers['content-disposition'])).toMatch(new RegExp(`^attachment; filename="${fileName.replace(/\./g, '\\.')}"`));
    return exportSheets(reply.bytes);
  };

  it('exports the whole project of one log type, its own rows only, named after the project, log and period', async () => {
    const all = await exported('', `${code}-SD-all.xlsx`);
    expect(sheetsOf(all)).toEqual([['SD Log', 5]]);
    expect(hasText(all, 'SD-900')).toBe(false);
    const [sheet] = all;
    if (sheet === undefined) throw new Error('no sheet');
    expect(sheet.title).toBe(`${code} · Shop Drawings register`);
    expect([metaOf(sheet, 'Log'), metaOf(sheet, 'Period'), metaOf(sheet, 'Filters applied')]).toEqual(['Shop Drawings', 'Whole project', 'None']);
    expect(metaOf(sheet, 'Exported')).toBeInstanceOf(Date);
    // Dates are real dates of the same calendar day (Excel sorts and filters them).
    expect(columnOf(sheet, 'Date Submitted')).toContainEqual(new Date('2026-01-01T00:00:00.000Z'));
    const ms = await exported('?logType=MS', `${code}-MS-all.xlsx`);
    expect(sheetsOf(ms)).toEqual([['MS Log', 1]]);
  });

  it('takes whole months, first to last day, by Date Submitted or Planned Submission Date for NS rows', async () => {
    const quarter = await exported('?fromMonth=2026-01&toMonth=2026-03', `${code}-SD-2026-01_to_2026-03.xlsx`);
    expect(sheetsOf(quarter)).toEqual([['SD Log', 3]]);
    expect(quarter[0] === undefined ? null : metaOf(quarter[0], 'Period')).toBe('Jan 2026 – Mar 2026');
    expect(['SD-JAN', 'SD-NS-FEB', 'SD-MAR'].every((ref) => hasText(quarter, ref))).toBe(true);
    expect(hasText(quarter, 'SD-DEC') || hasText(quarter, 'SD-APR')).toBe(false);
    const february = await exported('?fromMonth=2026-02&toMonth=2026-02', `${code}-SD-2026-02.xlsx`);
    expect(sheetsOf(february)).toEqual([['SD Log', 1]]);
    expect(hasText(february, 'SD-NS-FEB')).toBe(true);
    expect(sheetsOf(await exported('?fromMonth=2025-12&toMonth=2025-12', `${code}-SD-2025-12.xlsx`))).toEqual([['SD Log', 1]]);
    expect(sheetsOf(await exported('?fromMonth=2020-01&toMonth=2020-01', `${code}-SD-2020-01.xlsx`))).toEqual([['Register', 0]]);
  });

  it('keeps the other filters as the list, and refuses bad queries and days', async () => {
    expect(sheetsOf(await exported('?q=SD-MAR', `${code}-SD-all.xlsx`))).toEqual([['SD Log', 1]]);
    expect(sheetsOf(await exported('?status=NS&fromMonth=2026-01&toMonth=2026-12', `${code}-SD-2026-01_to_2026-12.xlsx`))).toEqual([['SD Log', 1]]);
    const refused = [
      'logType=SD,MS', 'colour=red', 'page=2', 'projectIds=x', 'from=2026-01-01&to=2026-01-31',
      'fromMonth=2026-01', 'toMonth=2026-01', 'fromMonth=2026-03&toMonth=2026-01', 'fromMonth=2026-13&toMonth=2026-13', 'fromMonth=2026-1&toMonth=2026-2',
    ];
    for (const query of refused) expect((await viewer.get(`${base()}?${query}`)).status, query).toBe(400);
  });

  it('keeps a member to their projects, needs a session, and has no portfolio export', async () => {
    expect((await viewer.get(`/projects/${other.id}/exports/submittals`)).status).toBe(404);
    const admin = await h.admin.get(`/projects/${other.id}/exports/submittals`);
    expect(admin.status).toBe(200);
    expect(String(admin.headers['content-disposition'])).toContain(`filename="${other.code}-SD-all.xlsx"`);
    const theirs = await exportSheets(admin.bytes);
    expect(hasText(theirs, 'SD-900') && !hasText(theirs, 'SD-JAN')).toBe(true);
    expect((await new Client(h.app.getHttpServer()).get(base())).status).toBe(401);
    expect((await viewer.get('/portfolio/exports/submittals')).status).toBe(404);
  });
});
