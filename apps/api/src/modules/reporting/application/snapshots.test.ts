import { MonthAwaitingCloseListSchema, MonthEndSnapshotSchema, PortfolioSnapshotSchema } from '@innovo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { readExportSheets } from '@innovo/importer/fixtures';
import { ADMIN_ID, createWorld, msSampleRows, must, projectOf, row } from './reporting.fixture';

const MONTH = '2026-09';
const ctx = (world: ReturnType<typeof createWorld>, id = 'i128') => ({ projectId: id, month: MONTH, closedById: ADMIN_ID, world });

function setup() {
  const world = createWorld();
  world.add(projectOf('i128'));
  return world;
}

describe('month states', () => {
  it('lists the months of one log type only (D40)', async () => {
    const world = setup();
    const { items } = await world.months.execute('i128', 'AB');
    expect(items.map((m) => m.month)).toEqual(['2026-10']);
    expect(items[0]).toMatchObject({ state: 'LIVE' });
  });

  it('labels the current month LIVE and ended months NOT_CLOSED until an admin closes them', async () => {
    const world = setup();
    const { items } = await world.months.execute('i128', 'MS');
    expect(items.find((m) => m.month === '2026-10')).toEqual({ month: '2026-10', state: 'LIVE', latestVersion: null });
    expect(items.find((m) => m.month === MONTH)).toEqual({ month: MONTH, state: 'NOT_CLOSED', latestVersion: null });
    expect(items.map((m) => m.month)).toEqual([...items.map((m) => m.month)].sort());
  });

  it('shows CLOSED with the latest version after a close', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    const { items } = await world.months.execute('i128', 'MS');
    expect(items.find((m) => m.month === MONTH)).toEqual({ month: MONTH, state: 'CLOSED', latestVersion: 1 });
  });
});

describe('closing a month', () => {
  it('freezes one version per log type with the figures of the last day of the month', async () => {
    const world = setup();
    const closed = await world.close.execute(ctx(world));
    expect(closed).toHaveLength(1);
    const [snap] = closed;
    expect(MonthEndSnapshotSchema.safeParse(snap).success).toBe(true);
    expect(snap).toMatchObject({ logType: 'MS', month: MONTH, version: 1, trigger: 'CLOSE', reason: null });
    expect(snap?.reportDate).toBe('2026-09-30');
    expect(snap?.kpis.reportDate).toBe('2026-09-30');
    expect(snap?.closedBy).toEqual({ id: ADMIN_ID, name: `Name of ${ADMIN_ID}` });
    expect(snap?.rejectionTarget).toBe(0.1);
    expect(snap?.sourceFiles).toEqual([{ id: 'file-i128', eTag: 'e1', lastSavedAt: '2026-10-18T09:00:00.000Z' }]);
  });

  it('refuses a month that has not ended and a project that is not active', async () => {
    const world = setup();
    world.add(projectOf('pend', { status: 'PENDING' }));
    await expect(world.close.execute({ ...ctx(world), month: '2026-10' })).rejects.toMatchObject({ code: 'MONTH_NOT_ENDED' });
    await expect(world.close.execute(ctx(world, 'pend'))).rejects.toMatchObject({ code: 'PROJECT_NOT_ACTIVE' });
  });

  it('refuses to close a closed month again and a project with no data', async () => {
    const world = setup();
    world.add(projectOf('empty'), []);
    must(world.projects.get('empty')).files.length = 0;
    await world.close.execute(ctx(world));
    await expect(world.close.execute(ctx(world))).rejects.toMatchObject({ code: 'MONTH_ALREADY_CLOSED' });
    await expect(world.close.execute(ctx(world, 'empty'))).rejects.toMatchObject({ code: 'NOTHING_TO_CLOSE' });
  });

  it('does not move when the live data changes afterwards (frozen, never recomputed)', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    const key = { projectId: 'i128', logType: 'MS' as const, month: MONTH };
    const before = await world.snapshot.execute(key);
    const entry = must(world.projects.get('i128'));
    entry.rows = entry.rows.map((r) => (r.consultantCode === 'E' ? { ...r, consultantCode: 'A' as const } : r));
    const after = await world.snapshot.execute(key);
    expect(after).toEqual(before);
  });

  it('freezes effective values: a correction in effect at closing time is in the figures', async () => {
    const plain = setup();
    const [without] = await plain.close.execute(ctx(plain));
    const world = setup();
    const entry = must(world.projects.get('i128'));
    const target = entry.rows.find((r) => r.consultantCode === 'E');
    entry.corrections.push({
      id: 'c1',
      rowKey: target?.rowKey ?? '',
      field: 'consultantCode',
      excelValue: 'E',
      correctedValue: 'A',
      reason: 'Typing error in the log',
      correctedBy: 'tm',
      correctedAt: '2026-10-10T10:00:00Z',
      status: 'ACTIVE',
      conflictExcelValue: null,
      resolution: null,
    });
    const [withFix] = await world.close.execute(ctx(world));
    expect(withFix?.kpis.tiles.approved.count).toBe((without?.kpis.tiles.approved.count ?? 0) + 1);
    expect(withFix?.kpis.tiles.total).toBe(without?.kpis.tiles.total);
  });
});

describe('re-closing', () => {
  it('needs a reason, then adds version 2 and keeps version 1', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    await expect(world.reclose.execute({ ...ctx(world), reason: '  ' })).rejects.toMatchObject({ code: 'RECLOSE_REASON_REQUIRED' });
    const reason = 'The consultant returned late replies.';
    const [next] = await world.reclose.execute({ ...ctx(world), reason });
    expect(next).toMatchObject({ version: 2, trigger: 'RECLOSE', reason });
    const { items } = await world.versions.execute('i128', MONTH, 'MS');
    expect(items.map((v) => v.version)).toEqual([1, 2]);
    expect((await world.snapshot.execute({ projectId: 'i128', logType: 'MS', month: MONTH })).version).toBe(2);
    expect((await world.snapshot.execute({ projectId: 'i128', logType: 'MS', month: MONTH, version: 1 })).trigger).toBe('CLOSE');
  });

  it('refuses a month that was never closed (404 NOT_FOUND mapping)', async () => {
    const world = setup();
    await expect(world.reclose.execute({ ...ctx(world), reason: 'A long enough reason' })).rejects.toMatchObject({
      code: 'MONTH_NOT_CLOSED',
    });
    await expect(world.snapshot.execute({ projectId: 'i128', logType: 'MS', month: MONTH })).rejects.toMatchObject({
      code: 'MONTH_NOT_CLOSED',
    });
  });
});

describe('frozen rows', () => {
  it('pages the frozen latest rows of the closed month', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    const key = { projectId: 'i128', logType: 'MS' as const, month: MONTH };
    const page = await world.rowsPage.execute({ key, page: 2, pageSize: 15 });
    expect(page).toMatchObject({ page: 2, pageSize: 15, total: 40, totalPages: 3 });
    expect(page.items).toHaveLength(15);
    await expect(world.rowsPage.execute({ key: { ...key, month: '2026-08' } })).rejects.toMatchObject({ code: 'MONTH_NOT_CLOSED' });
  });
});

describe('portfolio close and portfolio snapshot', () => {
  function portfolio() {
    const world = createWorld();
    world.add(projectOf('p1'));
    world.add(projectOf('p2'), [row({ logType: 'MS', submittalRef: 'X-1', consultantCode: 'C', dateSubmitted: '2026-08-01' })]);
    world.add(projectOf('p3', { status: 'PENDING' }));
    return world;
  }
  const visible = ['p1', 'p2', 'p3'];

  it('closes every active project that still has open logs and skips the closed ones', async () => {
    const world = portfolio();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    const done = await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: visible });
    expect(done).toEqual({ month: MONTH, queued: [{ projectId: 'p2', code: 'P2' }] });
    expect(await world.jobs.drain()).toBe(1);
    expect((await world.store.versionsOfMonth(['p1', 'p2', 'p3'], MONTH)).map((v) => v.projectId)).toEqual(['p1', 'p2']);
    expect(await world.closeAll.execute({ month: MONTH, closedById: ADMIN_ID, visibleProjectIds: visible })).toEqual({ month: MONTH, queued: [] });
    await expect(
      world.closeAll.execute({ month: '2026-10', closedById: ADMIN_ID, visibleProjectIds: visible }),
    ).rejects.toMatchObject({ code: 'MONTH_NOT_ENDED' });
  });

  it('sums the stored project snapshots, recomputes the rates and lists projects without a snapshot', async () => {
    const world = portfolio();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    const p1 = await world.snapshot.execute({ projectId: 'p1', logType: 'MS', month: MONTH });
    const sum = await world.portfolioSnapshot.execute({ month: MONTH, logType: 'MS', visibleProjectIds: visible });
    expect(PortfolioSnapshotSchema.safeParse(sum).success).toBe(true);
    expect(sum.projectIds).toEqual(['p1']);
    expect(sum.missingProjectIds).toEqual(['p2']);
    expect(sum.kpis.tiles.total).toBe(p1.kpis.tiles.total);
    await world.close.execute({ projectId: 'p2', month: MONTH, closedById: ADMIN_ID });
    const both = await world.portfolioSnapshot.execute({ month: MONTH, logType: 'MS', visibleProjectIds: visible });
    expect(both.kpis.tiles.total).toBe(p1.kpis.tiles.total + 1);
    expect(both.kpis.tiles.reviseOrRejected.rate).toBeCloseTo(both.kpis.tiles.reviseOrRejected.count / both.kpis.tiles.total, 9);
    expect(both.kpis.byProject.map((p) => p.code)).toEqual(['P1', 'P2']);
    expect(both.logType).toBe('MS');
  });

  it('reads the newest version of every project in one store read, not one read per project', async () => {
    const world = portfolio();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    await world.close.execute({ projectId: 'p2', month: MONTH, closedById: ADMIN_ID });
    await world.reclose.execute({ projectId: 'p2', month: MONTH, closedById: ADMIN_ID, reason: 'Late returns' });
    const finds = vi.spyOn(world.store, 'find');
    const newest = vi.spyOn(world.store, 'newestOfMonth');
    const sum = await world.portfolioSnapshot.execute({ month: MONTH, logType: 'MS', visibleProjectIds: visible });
    expect(finds).not.toHaveBeenCalled();
    expect(newest).toHaveBeenCalledTimes(1);
    expect(sum.projectIds).toEqual(['p1', 'p2']);
    const p2 = await world.snapshot.execute({ projectId: 'p2', logType: 'MS', month: MONTH });
    expect(p2.version).toBe(2);
    expect(sum.kpis.byProject.find((p) => p.code === 'P2')?.tiles).toEqual(p2.kpis.tiles);
  });

  it('sums one log type only (D40): the AB snapshots never mix with the MS ones', async () => {
    const world = portfolio();
    const ab = row({ logType: 'AB', submittalRef: 'AB-1', consultantCode: 'A', dateSubmitted: '2026-08-01', dateReturned: '2026-08-20' });
    must(world.projects.get('p2')).rows.push({ ...ab, rowKey: 'ab-1' });
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });
    const closed = await world.close.execute({ projectId: 'p2', month: MONTH, closedById: ADMIN_ID });
    expect(closed.map((s) => s.logType).sort()).toEqual(['AB', 'MS']);
    const abSum = await world.portfolioSnapshot.execute({ month: MONTH, logType: 'AB', visibleProjectIds: visible });
    expect(abSum).toMatchObject({ logType: 'AB', projectIds: ['p2'], missingProjectIds: ['p1'] });
    expect(abSum.kpis.tiles.total).toBe(1);
    expect(abSum.kpis.tiles.approved.count).toBe(1);
    const msSum = await world.portfolioSnapshot.execute({ month: MONTH, logType: 'MS', visibleProjectIds: visible });
    expect(msSum.projectIds).toEqual(['p1', 'p2']);
    expect(msSum.kpis.tiles.total).toBe((await world.snapshot.execute({ projectId: 'p1', logType: 'MS', month: MONTH })).kpis.tiles.total + 1);
  });
});

describe('exports', () => {
  it('writes the closed month as .xlsx (formula-safe) and as .pdf', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    const xlsx = await world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'xlsx', logType: 'MS' });
    expect(xlsx.fileName).toBe('I128-2026-09.xlsx');
    expect(xlsx.contentType).toContain('spreadsheetml');
    expect(new TextDecoder().decode(xlsx.bytes.slice(0, 2))).toBe('PK');
    const pdf = await world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'pdf', logType: 'MS' });
    expect(pdf).toMatchObject({ fileName: 'I128-2026-09.pdf', contentType: 'application/pdf' });
    expect(world.printed[0]).toMatchObject({ project: { code: 'I128' }, snapshot: { month: MONTH, logType: 'MS' }, closedOn: '2026-10-19', change: null });
    await expect(world.exporter.execute({ projectId: 'i128', month: '2026-08', format: 'pdf', logType: 'MS' })).rejects.toMatchObject({
      code: 'MONTH_NOT_CLOSED',
    });
    await expect(world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'pdf', logType: 'SD' })).rejects.toMatchObject({
      code: 'MONTH_NOT_CLOSED',
    });
  });

  it('prefixes formula-looking text in the frozen rows with an apostrophe, as every Excel export does', async () => {
    const world = createWorld();
    const [first, ...rest] = msSampleRows();
    world.add(projectOf('i128'), [{ ...must(first), title: '=SUM(A1)', materialDescription: '=SUM(A1)' }, ...rest]);
    await world.close.execute(ctx(world));
    const xlsx = await world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'xlsx', logType: 'MS' });
    const cells = (await readExportSheets(xlsx.bytes)).flatMap((sheet) => sheet.rows.flat());
    expect(cells).toContain("'=SUM(A1)");
    expect(cells).not.toContain('=SUM(A1)');
  });

  it('audits every produced month-end export with its format, log, month and file; a refused one is not audited', async () => {
    const world = setup();
    await world.close.execute(ctx(world));
    await world.exporter.execute({ projectId: 'i128', month: MONTH, format: 'xlsx', logType: 'MS' });
    await world.reportExporter.execute('i128', MONTH);
    await expect(world.exporter.execute({ projectId: 'i128', month: '2026-08', format: 'pdf', logType: 'MS' })).rejects.toThrow();
    const exported = (fileName: string, format: string, logType: string | null) => ({
      action: 'export.created',
      entityType: 'project',
      entityId: 'i128',
      projectId: 'i128',
      actorId: null,
      after: { kind: 'month-report', format, logType, period: MONTH, fileName },
    });
    expect(world.audit.entries).toEqual([exported('I128-2026-09.xlsx', 'xlsx', 'MS'), exported('I128-2026-09-all-logs.pdf', 'pdf', null)]);
  });
});

describe('months awaiting close (D62: in the app, no e-mail)', () => {
  it('lists every ended month a log type has not closed, active projects only, newest month first', async () => {
    const world = createWorld('2026-11-03');
    world.add(projectOf('p1'));
    world.add(projectOf('p2'));
    world.add(projectOf('p3', { status: 'PENDING' }));
    await world.close.execute({ projectId: 'p2', month: '2026-10', closedById: ADMIN_ID });
    const { items } = await world.awaitingClose.execute();
    expect(MonthAwaitingCloseListSchema.parse({ items }).items).toHaveLength(items.length);
    expect(items.filter((i) => i.month === '2026-10').map((i) => i.project.code)).toEqual(['P1']);
    expect(items.some((i) => i.project.code === 'P3')).toBe(false);
    expect(items.map((i) => i.month)).toEqual([...items.map((i) => i.month)].sort().reverse());
    expect(items.find((i) => i.project.code === 'P1' && i.month === '2026-10')?.logTypes.length).toBeGreaterThan(0);
    // The current month is live, never awaiting close.
    expect(items.some((i) => i.month === '2026-11')).toBe(false);
  });

  it('is empty when every ended month is closed', async () => {
    const world = createWorld('2026-11-03');
    world.add(projectOf('p1'));
    for (const { month } of (await world.awaitingClose.execute()).items)
      await world.close.execute({ projectId: 'p1', month, closedById: ADMIN_ID });
    expect((await world.awaitingClose.execute()).items).toEqual([]);
  });
});
