import { KpiSummarySchema } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import msExpected from '../../../../../../docs/data/fixtures/ms-sample-expected.json';
import { buildKpiSummary } from './kpi-summary';
import { createWorld, projectOf, row, unifiedSettings } from './reporting.fixture';

const MS = { logType: 'MS' } as const;
const SD = { logType: 'SD' } as const;
const AB = { logType: 'AB' } as const;

describe('GetProjectKpis (Material template sample, report date 2026-10-19)', () => {
  const world = createWorld();
  world.add(projectOf('i128'));

  it('produces the numbers of the template Dashboard (docs/data/fixtures)', async () => {
    const kpis = await world.kpis.execute('i128', MS);
    expect(KpiSummarySchema.safeParse(kpis).success).toBe(true);
    expect(kpis.reportDate).toBe(msExpected.reportDate);
    const t = kpis.tiles;
    expect(t.total).toBe(msExpected.kpis.total);
    expect(t.approved.count).toBe(msExpected.kpis.approved);
    expect(t.underReview.count).toBe(msExpected.kpis.underReview);
    expect(t.reviseOrRejected.count).toBe(msExpected.kpis.reviseOrRejected);
    expect(t.overdue.count).toBe(msExpected.kpis.overdue);
    expect(t.lateVsPlan.count).toBe(msExpected.kpis.lateVsPlan);
    expect(kpis.approvalRate).toBeCloseTo(msExpected.kpis.approvalRate, 6);
    expect(kpis.statusCounts).toEqual(msExpected.latestStatusCounts);
    expect(kpis.revisionStates).toEqual(msExpected.revisionStates);
    expect(kpis.bases).toEqual(msExpected.rateBases);
  });

  it('puts a rate next to every summary count, never rounded', async () => {
    const { tiles, bases } = await world.kpis.execute('i128', MS);
    expect(tiles.approved.rate).toBeCloseTo(msExpected.rates.approved, 9);
    expect(tiles.overdue.rate).toBeCloseTo(msExpected.kpis.overdue / bases.withConsultant, 9);
    expect(tiles.lateVsPlan.rate).toBeCloseTo(msExpected.kpis.lateVsPlan / bases.notSubmitted, 9);
  });

  it('reports 12 months of progress over all revisions', async () => {
    const { monthlyProgress } = await world.kpis.execute('i128', MS);
    expect(monthlyProgress.months).toHaveLength(12);
    for (const want of msExpected.monthlyProgress) {
      const got = monthlyProgress.months.find((m) => m.month === want.month);
      expect(got?.submitted, want.month).toBe(want.submitted);
      expect(got?.approved, want.month).toBe(want.approved);
      expect(got?.cumulativeApprovalRate ?? 0, want.month).toBeCloseTo(want.cumulativeApprovalRate, 3);
    }
  });

  it('applies the dimension filters of D5 and echoes them', async () => {
    const all = await world.kpis.execute('i128', MS);
    const sub = all.bySubcontractor[0]?.label ?? '';
    const filtered = await world.kpis.execute('i128', { ...MS, subcontractor: [sub] });
    expect(filtered.tiles.total).toBe(all.bySubcontractor[0]?.total);
    expect(filtered.scope.filters).toEqual({ logType: 'MS', subcontractor: [sub] });
  });

  it('uses the effective values: a Technical Manager correction moves the figures', async () => {
    const w = createWorld();
    const entry = w.add(projectOf('i129'));
    const before = await w.kpis.execute('i129', MS);
    const target = entry.rows.find((r) => r.consultantCode === 'E');
    expect(target).toBeDefined();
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
    const after = await w.kpis.execute('i129', MS);
    expect(after.tiles.approved.count).toBe(before.tiles.approved.count + 1);
    expect(after.tiles.total).toBe(before.tiles.total);
  });

  it('leaves retired legacy rows out of every figure', async () => {
    const w = createWorld();
    const entry = w.add(projectOf('i130'));
    const base = (await w.kpis.execute('i130', MS)).tiles.total;
    entry.rows.push(
      ...[row({ logType: 'MS', submittalRef: 'OLD', source: 'LEGACY', retired: true, consultantCode: 'A' })].map(
        (r, i) => ({ ...r, rowKey: `legacy-${i}` }),
      ),
    );
    expect((await w.kpis.execute('i130', MS)).tiles.total).toBe(base);
  });

  it('answers with the oldest file save time as "fileLastSavedAt"', async () => {
    expect((await world.kpis.execute('i128', MS)).fileLastSavedAt).toBe('2026-10-18T09:00:00.000Z');
  });

  it('never combines the logs (D40): each log type has its own figures and no cross-log bar', async () => {
    const w = createWorld();
    const entry = w.add(projectOf('i131'));
    const ms = await w.kpis.execute('i131', MS);
    entry.rows.push(
      ...[
        row({ logType: 'AB', submittalRef: 'AB-1', consultantCode: 'A', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' }),
        row({ logType: 'AB', submittalRef: 'AB-2', consultantCode: null, dateSubmitted: '2026-10-01' }),
      ].map((r, i) => ({ ...r, rowKey: `ab-${i}` })),
    );
    const ab = await w.kpis.execute('i131', AB);
    expect(ab.tiles.total).toBe(2);
    expect(ab.tiles.approved.count).toBe(1);
    expect(ab.scope.filters).toEqual(AB);
    expect((await w.kpis.execute('i131', MS)).tiles).toEqual(ms.tiles);
    expect((await w.kpis.execute('i131', SD)).tiles.total).toBe(0);
    expect(ab).not.toHaveProperty('byLogType');
  });

  it('D52: loading only the requested log type gives the figures of the whole project', async () => {
    const w = createWorld();
    const entry = w.add(projectOf('i132'));
    entry.rows.push(
      ...[
        row({ logType: 'SD', submittalRef: 'M-0001', rev: 3, consultantCode: 'C', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' }),
        row({ logType: 'SD', submittalRef: 'S-1', consultantCode: 'A', dateSubmitted: '2026-08-01', dateReturned: '2026-08-10' }),
      ].map((r, i) => ({ ...r, rowKey: `sd-${i}` })),
    );
    const narrowed = await w.kpis.execute('i132', MS);
    const whole = buildKpiSummary({
      inputs: [{ project: entry.project, data: { rows: entry.rows, corrections: [] }, files: entry.files }],
      filters: MS,
      reportDate: narrowed.reportDate,
      portfolio: false,
    });
    expect(narrowed).toEqual(whole);
  });

  it('fails with a typed error for an unknown project', async () => {
    await expect(world.kpis.execute('nope', MS)).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
  });
});

describe('GetPortfolioKpis', () => {
  const world = createWorld();
  world.add(projectOf('p1'));
  world.add(projectOf('p2'), [row({ logType: 'MS', submittalRef: 'X-1', consultantCode: 'C', dateSubmitted: '2026-10-01' })]);
  world.add(projectOf('p3', { status: 'PENDING' }));
  const visible = ['p1', 'p2', 'p3'];

  it('sums the counts of active projects and recomputes the rates (pending projects stay out)', async () => {
    const one = await world.kpis.execute('p1', MS);
    const kpis = await world.portfolioKpis.execute({ visibleProjectIds: visible, filters: MS });
    expect(kpis.scope.projectIds).toEqual(['p1', 'p2']);
    expect(kpis.tiles.total).toBe(one.tiles.total + 1);
    expect(kpis.tiles.reviseOrRejected.count).toBe(one.tiles.reviseOrRejected.count + 1);
    expect(kpis.tiles.reviseOrRejected.rate).toBeCloseTo(kpis.tiles.reviseOrRejected.count / kpis.tiles.total, 9);
    expect(kpis.byProject.map((p) => p.code)).toEqual(['P1', 'P2']);
  });

  it('shows only projects the caller may see and honours the projectIds filter', async () => {
    const mine = await world.portfolioKpis.execute({ visibleProjectIds: ['p2'], filters: MS });
    expect(mine.scope.projectIds).toEqual(['p2']);
    const narrowed = await world.portfolioKpis.execute({ visibleProjectIds: visible, filters: { ...MS, projectIds: ['p2'] } });
    expect(narrowed.tiles.total).toBe(1);
  });

  it('has no rejection target when projects differ', async () => {
    const w = createWorld();
    w.add(projectOf('a', { settings: { ...unifiedSettings(), rejectionTarget: 0.1 } }));
    w.add(projectOf('b', { settings: { ...unifiedSettings(), rejectionTarget: 0.2 } }));
    const kpis = await w.portfolioKpis.execute({ visibleProjectIds: ['a', 'b'], filters: MS });
    expect(kpis.rejection.target).toBeNull();
  });
});
