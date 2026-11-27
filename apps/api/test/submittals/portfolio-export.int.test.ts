import type { LogType } from '@innovo/contracts';
import { workbookSheets } from '@innovo/importer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SubmittalLog } from '../../src/modules/submittals';
import { actorContext } from '../../src/platform/actor-context';
import { createProject, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { Client, record, startHarness, type Harness } from './support';

/** Sheet name and data rows (header excluded) of an exported workbook. */
const sheetsOf = (bytes: Buffer): [string, number][] => workbookSheets(bytes, '').map((s) => [s.name, s.rows - 1]);
/** The writer stores the sheet XML uncompressed with text cells inline (`<c t="str"><v>…</v></c>`): findable as is. */
const hasText = (bytes: Buffer, text: string): boolean => bytes.toString('latin1').includes(`<v>${text}</v>`);

/** GET /api/portfolio/exports/submittals (D58): the Register on "All projects" as .xlsx, one log type, visible projects only. */
describe('portfolio register export (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let viewer: Client;
  let other: { id: string; code: string };
  let ownCode = '';

  const apply = async (projectId: string, logType: LogType, refs: string[]) => {
    // The harness project already has its active SD file.
    const file = projectId === h.projectId && logType === 'SD' ? { id: h.fileId } : await createSourceFile(db.prisma, projectId, logType);
    const records = refs.map((submittalRef) =>
      logType === 'MS' ? record({ logType, submittalRef, dateSubmitted: '2026-09-02' }, 'MS Log') : record({ submittalRef, dateSubmitted: '2026-09-02' }),
    );
    const sync = { projectId, logType, source: 'UNIFIED' as const, sourceFileId: file.id, syncRunId: crypto.randomUUID(), records };
    // A sync writes as the system (row-level security, ADR-0019).
    await actorContext.runAsSystem(() => h.app.get(SubmittalLog).applySync(sync));
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    viewer = (await h.user('VIEWER')).client;
    ownCode = (await db.prisma.project.findUniqueOrThrow({ where: { id: h.projectId } })).code;
    other = await createProject(db.prisma, { status: 'ACTIVE' });
    const pending = await createProject(db.prisma, { status: 'PENDING' });
    await apply(h.projectId, 'SD', ['SD-001', 'SD-002']);
    await apply(h.projectId, 'MS', ['MS-001']);
    await apply(other.id, 'SD', ['SD-900']);
    await apply(pending.id, 'SD', ['SD-PENDING']);
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('exports only the projects the caller may see, with a Project column', async () => {
    const reply = await viewer.get('/portfolio/exports/submittals');
    expect(reply.status).toBe(200);
    expect(reply.bytes.subarray(0, 2).toString()).toBe('PK');
    expect(String(reply.headers['content-disposition'])).toMatch(/^attachment; filename="portfolio-SD-register\.xlsx"/);
    expect(sheetsOf(reply.bytes)).toEqual([['SD Log', 2]]);
    expect(hasText(reply.bytes, 'Project')).toBe(true);
    expect(hasText(reply.bytes, ownCode)).toBe(true);
    expect(hasText(reply.bytes, other.code)).toBe(false);
    expect(hasText(reply.bytes, 'SD-PENDING')).toBe(false);
  });

  it('gives an admin every active project (never pending ones), narrowed by projectIds', async () => {
    const all = (await h.admin.get('/portfolio/exports/submittals')).bytes;
    expect(sheetsOf(all)).toEqual([['SD Log', 3]]);
    expect(hasText(all, other.code) && hasText(all, 'SD-900') && !hasText(all, 'SD-PENDING')).toBe(true);
    const narrowed = (await h.admin.get(`/portfolio/exports/submittals?projectIds=${other.id}`)).bytes;
    expect(sheetsOf(narrowed)).toEqual([['SD Log', 1]]);
    expect(hasText(narrowed, ownCode)).toBe(false);
    // An id the viewer cannot see is ignored, never an error.
    const hidden = await viewer.get(`/portfolio/exports/submittals?projectIds=${other.id}`);
    expect(hidden.status).toBe(200);
    expect(sheetsOf(hidden.bytes)).toEqual([['Register', 0]]);
  });

  it('exports one log type per request, with the same filters, and refuses bad queries', async () => {
    const ms = await viewer.get('/portfolio/exports/submittals?logType=MS');
    expect(String(ms.headers['content-disposition'])).toContain('portfolio-MS-register.xlsx');
    expect(sheetsOf(ms.bytes)).toEqual([['MS Log', 1]]);
    expect(sheetsOf((await viewer.get('/portfolio/exports/submittals?q=SD-002')).bytes)).toEqual([['SD Log', 1]]);
    for (const query of ['logType=SD,MS', 'colour=red', 'page=2'])
      expect((await viewer.get(`/portfolio/exports/submittals?${query}`)).status, query).toBe(400);
  });

  it('needs a session', async () => {
    const anonymous = await new Client(h.app.getHttpServer()).get('/portfolio/exports/submittals');
    expect(anonymous.status).toBe(401);
  });
});
