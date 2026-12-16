import {
  KpiSummarySchema,
  MonthAwaitingCloseListSchema,
  MonthEndSnapshotSchema,
  MonthStatusListSchema,
  PackageBreakdownSchema,
  PortfolioSnapshotSchema,
  ProjectListSchema,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorProfileSchema,
  SubmittalPageSchema,
  type LogType,
} from '@innovo/contracts';
import { defaultProjectSettings } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { PROJECT_CONFIG, type ProjectConfigReader } from '../../src/modules/projects';
import { SubmittalLog } from '../../src/modules/submittals';
import { createProject, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { record, startHarness, type Client, type Harness } from '../submittals/support';
import { asSystem } from '../db/system-actor';

/** Rule settings straight from the project row (review days, target) plus the unified defaults: no reference seed needed. */
function projectConfig(prisma: PrismaClient): ProjectConfigReader {
  const build = (p: { id: string; code: string; name: string; status: 'PENDING' | 'ACTIVE' | 'ARCHIVED'; reviewDaysRev0: number; reviewDaysResubmission: number }) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    status: p.status,
    settings: defaultProjectSettings(p.reviewDaysRev0, p.reviewDaysResubmission),
  });
  return {
    getProjectConfig: async (id) => {
      const p = await prisma.project.findUnique({ where: { id } });
      return p === null ? null : build(p);
    },
    listActiveProjects: async () => (await prisma.project.findMany({ where: { status: 'ACTIVE' } })).map(build),
    getProjectConfigs: async (ids) => (await prisma.project.findMany({ where: { id: { in: [...ids] } }, orderBy: { code: 'asc' } })).map(build),
    findProjectByCode: () => Promise.resolve(null),
  };
}

/** The template's status table: the project-list figures read the KPI buckets from it (v_project_status_codes). */
async function seedStatusCodes(prisma: PrismaClient, projectIds: readonly string[]): Promise<void> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
  await prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
  await prisma.project.updateMany({ where: { id: { in: [...projectIds] } }, data: { templateVersionId: template.id } });
}

const MONTH = '2026-09';
const ALFUTTAIM = 'alfuttaim';

/**
 * D40-D42 end to end over the whole app and real PostgreSQL: every KPI, subcontractor and snapshot endpoint answers for
 * ONE log type (SD by default), As Built is a log of its own (D41), and a subcontractor is matched across projects by
 * the normalised name (case, spaces, punctuation ignored).
 */
describe('one log type per view, As Built and subcontractors (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let h: Harness;
  let admin: Client;
  let p2 = '';
  let log: SubmittalLog;

  const apply = (projectId: string, logType: LogType, fileId: string, records: ReturnType<typeof record>[]) =>
    log.applySync({ projectId, logType, source: 'UNIFIED', sourceFileId: fileId, syncRunId: crypto.randomUUID(), records });
  const json = async (path: string) => {
    const reply = await admin.get(path);
    expect(reply.status, path).toBe(200);
    return reply.body;
  };

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma, {
      configure: (builder) => builder.overrideProvider(PROJECT_CONFIG).useValue(projectConfig(db.prisma)),
    });
    admin = h.admin;
    log = asSystem(h.app.get(SubmittalLog));
    p2 = (await createProject(db.prisma, { status: 'ACTIVE' })).id;
    await seedStatusCodes(db.prisma, [h.projectId, p2]);
    const abFile = (await createSourceFile(db.prisma, h.projectId, 'AB')).id;
    const p2File = (await createSourceFile(db.prisma, p2, 'SD')).id;
    await apply(h.projectId, 'SD', h.fileId, [
      record({ submittalRef: 'SD-1', dateSubmitted: '2026-09-01', consultantCode: 'A', dateReturned: '2026-09-10', subcontractor: 'Al-Futtaim L.L.C.' }),
      record({ submittalRef: 'SD-2', plannedSubmissionDate: '2026-09-05', subcontractor: 'Beta' }),
    ]);
    await apply(h.projectId, 'AB', abFile, [
      record({ logType: 'AB', submittalRef: 'SD-1', dateSubmitted: '2026-09-03', consultantCode: 'C', dateReturned: '2026-09-20', subcontractor: 'AL FUTTAIM LLC', location1: 'Podium' }, 'AB Log'),
    ]);
    await apply(p2, 'SD', p2File, [
      record({ submittalRef: 'X-1', dateSubmitted: '2026-09-02', consultantCode: 'B', dateReturned: '2026-09-12', subcontractor: 'al futtaim llc' }),
      record({ submittalRef: 'X-2', dateSubmitted: '2026-09-15', subcontractor: 'Gamma' }),
    ]);
  }, 240_000);
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });

  it('answers the project KPIs of one log type, Shop Drawings by default, never combined', async () => {
    const sd = KpiSummarySchema.parse(await json(`/projects/${h.projectId}/kpis`));
    expect(sd.scope.filters).toEqual({ logType: 'SD' });
    expect(sd.tiles).toMatchObject({ total: 2, approved: { count: 1, rate: 0.5 } });
    expect(sd).not.toHaveProperty('byLogType');
    const ab = KpiSummarySchema.parse(await json(`/projects/${h.projectId}/kpis?logType=AB`));
    expect(ab.tiles).toMatchObject({ total: 1, approved: { count: 0 }, reviseOrRejected: { count: 1, rate: 1 } });
    expect(ab.byLocation2).toHaveLength(1);
    expect(KpiSummarySchema.parse(await json(`/projects/${h.projectId}/kpis?logType=MS`)).tiles.total).toBe(0);
    for (const query of ['logType=SD,AB', 'logType=SD&logType=AB', 'logType=MS&location1=Podium'])
      expect((await admin.get(`/projects/${h.projectId}/kpis?${query}`)).status, query).toBe(400);
  });

  it('splits one log into packages (Location 1) that add up to its KPIs; Materials have none (ADR-0023)', async () => {
    const packages = async (query: string) => PackageBreakdownSchema.parse(await json(`/projects/${h.projectId}/packages${query}`));
    const sd = await packages('');
    expect(sd).toMatchObject({ logType: 'SD', hasPackages: true, totals: { total: 2, approved: 1, approvalRate: 0.5 } });
    expect(sd.packages.map((p) => [p.name, p.total])).toEqual([['(not set)', 2]]);
    const ab = await packages('?logType=AB');
    expect(ab.packages.map((p) => [p.name, p.total, p.reviseOrRejected])).toEqual([['Podium', 1, 1]]);
    const register = SubmittalPageSchema.parse(await json(`/projects/${h.projectId}/submittals?logType=AB&location1=Podium`));
    expect(register.total).toBe(1);
    const blank = SubmittalPageSchema.parse(await json(`/projects/${h.projectId}/submittals?location1=${encodeURIComponent('(not set)')}`));
    expect(blank.total).toBe(2);
    expect(await packages('?logType=MS')).toMatchObject({ hasPackages: false, packages: [] });
  });

  it('shows the project list figures of one log, current right after a sync (KPI read models refreshed)', async () => {
    const row = (body: unknown) => ProjectListSchema.parse(body).items.find((p) => p.id === h.projectId);
    expect(row(await json('/projects?logType=AB'))).toMatchObject({ logType: 'AB', logTypes: ['SD', 'AB'], total: 1, reviseOrRejected: 1 });
    expect(row(await json('/portfolio/projects'))).toMatchObject({ logType: 'SD', total: 2, approved: 1, approvalRate: 0.5 });
  });

  it('sums the portfolio over projects for the selected log type only', async () => {
    const sd = KpiSummarySchema.parse(await json('/portfolio/kpis'));
    expect(sd.tiles.total).toBe(4);
    expect(sd.byProject.map((p) => p.tiles.total).sort()).toEqual([2, 2]);
    const ab = KpiSummarySchema.parse(await json('/portfolio/kpis?logType=AB'));
    expect(ab.tiles.total).toBe(1);
    expect(ab.monthlyProgress.months.find((m) => m.month === MONTH)).toMatchObject({ submitted: 1, approved: 0 });
  });

  it('lists subcontractors across projects by normalised name, per log type (D42)', async () => {
    const sd = SubcontractorDirectorySchema.parse(await json('/portfolio/subcontractors'));
    const alFuttaim = sd.items.find((s) => s.key === ALFUTTAIM);
    expect(alFuttaim).toMatchObject({ total: 2, approved: 2, projectCount: 2, approvalRate: 1 });
    expect([...(alFuttaim?.aliases ?? [])].sort()).toEqual(['Al-Futtaim L.L.C.', 'al futtaim llc']);
    expect(sd.items.map((s) => s.key).sort()).toEqual([ALFUTTAIM, 'beta', 'gamma']);
    const ab = SubcontractorDirectorySchema.parse(await json('/portfolio/subcontractors?logType=AB'));
    expect(ab.items).toMatchObject([{ key: ALFUTTAIM, name: 'AL FUTTAIM LLC', total: 1, reviseOrRejected: 1, projectCount: 1 }]);
    const narrowed = SubcontractorDirectorySchema.parse(await json(`/portfolio/subcontractors?projectIds=${p2}`));
    expect(narrowed.items.map((s) => s.key).sort()).toEqual([ALFUTTAIM, 'gamma']);
  });

  it('answers one subcontractor: projects side by side, monthly history, their records and project KPIs', async () => {
    const profile = SubcontractorProfileSchema.parse(await json(`/portfolio/subcontractors/${ALFUTTAIM}`));
    expect(profile).toMatchObject({ key: ALFUTTAIM, logType: 'SD', totals: { total: 2, approved: 2 } });
    expect(profile.tiles.approved).toEqual({ count: 2, rate: 1 });
    expect(profile.projects.map((p) => p.projectId).sort()).toEqual([h.projectId, p2].sort());
    expect(profile.projects.every((p) => p.kpis.total === 1 && p.code.length > 0)).toBe(true);
    expect(profile.monthlyProgress.months.find((m) => m.month === MONTH)).toMatchObject({ submitted: 2, approved: 2 });
    expect(profile.progressByProject).toHaveLength(2);
    // The same page from a spelling of the name (keys are derived, never stored).
    const bySpelling = SubcontractorProfileSchema.parse(await json(`/portfolio/subcontractors/${encodeURIComponent('Al Futtaim, L.L.C.')}`));
    expect(bySpelling.totals).toEqual(profile.totals);

    const records = SubmittalPageSchema.parse(await json(`/portfolio/submittals?subcontractor=${ALFUTTAIM}`));
    expect(records.items.map((s) => s.submittalRef).sort()).toEqual(['SD-1', 'X-1']);
    const onP1 = KpiSummarySchema.parse(await json(`/projects/${h.projectId}/kpis?logType=AB&subcontractor=${ALFUTTAIM}`));
    expect(onP1.tiles.total).toBe(1);
    expect((await admin.get(`/portfolio/subcontractors/${ALFUTTAIM}?logType=MS`)).status).toBe(404);
    // Two submittals are no sample: no place, whatever the approval rate (docs/05 §15).
    expect(profile.performance.ranking).toMatchObject({ rank: null, sample: 2, minimum: 10 });
    const { logs } = SubcontractorLogsSchema.parse(await json(`/portfolio/subcontractors/${ALFUTTAIM}/logs`));
    expect(logs.map((l) => [l.logType, l.projectCount, l.tiles.total])).toEqual([['SD', 2, 2], ['MS', 0, 0], ['AB', 1, 1]]);
    expect((await admin.get('/portfolio/subcontractors/nobody')).status).toBe(404);
  });

  it('closes a month with one snapshot per log type incl. As Built, read and summed per log type', async () => {
    const url = `/projects/${h.projectId}/snapshots/${MONTH}/close`;
    const logsOf = (body: unknown) => (body as { items: unknown[] }).items.map((s) => MonthEndSnapshotSchema.parse(s).logType);
    const asBuiltOnly = await admin.post(url, { logType: 'AB' });
    expect(asBuiltOnly.status).toBe(201);
    expect(logsOf(asBuiltOnly.body)).toEqual(['AB']);
    expect((await admin.post(url, { logType: 'XX' })).status).toBe(400);
    const rest = await admin.post(url);
    expect(rest.status).toBe(201);
    expect(logsOf(rest.body)).toEqual(['SD']);
    expect(await db.prisma.monthSnapshot.count({ where: { projectId: h.projectId, logType: 'AB' } })).toBe(1);

    const ab = MonthEndSnapshotSchema.parse(await json(`/projects/${h.projectId}/snapshots/${MONTH}?logType=AB`));
    expect(ab.kpis.tiles.total).toBe(1);
    const rows = await json(`/projects/${h.projectId}/snapshots/${MONTH}/rows?logType=AB`);
    expect(rows).toMatchObject({ total: 1 });
    const months = MonthStatusListSchema.parse(await json(`/projects/${h.projectId}/months?logType=AB`));
    expect(months.items.find((m) => m.month === MONTH)).toMatchObject({ state: 'CLOSED', latestVersion: 1 });
    const p2Months = MonthStatusListSchema.parse(await json(`/projects/${p2}/months?logType=AB`));
    expect(p2Months.items.find((m) => m.month === MONTH)).toBeUndefined();

    const sum = PortfolioSnapshotSchema.parse(await json(`/portfolio/snapshots/${MONTH}?logType=AB`));
    expect(sum).toMatchObject({ logType: 'AB', projectIds: [h.projectId], missingProjectIds: [p2] });
    expect(sum.kpis.tiles.total).toBe(1);
    const sdSum = PortfolioSnapshotSchema.parse(await json(`/portfolio/snapshots/${MONTH}`));
    expect(sdSum).toMatchObject({ logType: 'SD', projectIds: [h.projectId] });
    expect(sdSum.kpis.tiles.total).toBe(2);

    const xlsx = await admin.get(`/projects/${h.projectId}/snapshots/${MONTH}/export.xlsx?logType=AB`);
    expect(xlsx.status).toBe(200);
    expect(xlsx.bytes.subarray(0, 2).toString()).toBe('PK');
    expect((await admin.get(`/projects/${h.projectId}/snapshots/${MONTH}/export.pdf?logType=MS`)).status).toBe(404);

    // D62: the ended months nobody closed, shown in the app (no e-mail): p2's Shop Drawings for September only.
    const awaiting = MonthAwaitingCloseListSchema.parse(await json('/months/awaiting-close'));
    expect(awaiting.items.filter((i) => i.month === MONTH)).toEqual([
      { project: expect.objectContaining({ id: p2 }), month: MONTH, logTypes: ['SD'], autoFreezeOn: null },
    ]);
  });
});
