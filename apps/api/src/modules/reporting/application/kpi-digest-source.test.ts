import type { Correction } from '@innovo/domain';
import { describe, expect, it, vi } from 'vitest';
import { SubcontractorNotFoundError } from '../domain/errors';
import type { KpiFilters } from './kpi-summary';
import {
  referencePortfolioKpis,
  referenceSubcontractorDirectory,
  referenceSubcontractorLogs,
  referenceSubcontractorProfile,
  type ReferenceScope,
} from './reference-kpis.fixture';
import { createWorld, msSampleRows, must, projectOf, row, unifiedSettings } from './reporting.fixture';

/**
 * ADR-0030 section 4: the portfolio KPIs and the subcontractor pages from KPI digests answer exactly what 1.2.0 answered
 * from the rows (`reference-kpis.fixture`), stored digests without a filter, computed ones with a filter.
 */
function worldOf() {
  const world = createWorld();
  const p1 = world.add(projectOf('p1'));
  const sample = msSampleRows();
  world.add(projectOf('p2', { settings: { ...unifiedSettings(21, 7), rejectionTarget: 0.2 } }), [
    ...sample.slice(10, 40).map((r) => ({ ...r, subcontractor: r.subcontractor?.toUpperCase() ?? null })),
    row({ logType: 'MS', submittalRef: 'X-1', consultantCode: 'C', dateSubmitted: '2026-10-01', subcontractor: 'Brand New Co' }),
  ]);
  world.add(projectOf('p3'), [row({ logType: 'SD', submittalRef: 'S-1', dateSubmitted: '2026-09-01' })]);
  world.add(projectOf('p4', { status: 'PENDING' }));
  const target = must(p1.rows[3]);
  const correction: Correction = {
    id: 'c1',
    rowKey: target.rowKey,
    field: 'consultantCode',
    excelValue: target.consultantCode,
    correctedValue: 'D',
    reason: 'Consultant letter not typed in the log',
    correctedBy: 'tm',
    correctedAt: '2026-10-01T08:00:00Z',
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
  };
  p1.corrections.push(correction);
  return world;
}

const VISIBLE = ['p3', 'p1', 'p2', 'p4'];

async function scopeOf(world: ReturnType<typeof createWorld>): Promise<ReferenceScope> {
  const active = await world.ports.directory.listActive();
  return {
    submittals: world.ports.reader,
    files: world.ports.files,
    projects: active.filter((p) => VISIBLE.includes(p.id)),
    today: world.clock.today(),
  };
}

/** No filter, each log type, and each kind of filter (the sample runs from Oct 2025 to the report day). */
function filtersOf(): KpiFilters[] {
  const category = must(unifiedSettings().materialItems.find((m) => m.name === 'Shoring & Excavation Support')?.category);
  return [
    { logType: 'MS' },
    { logType: 'SD' },
    { logType: 'AB' },
    { logType: 'MS', subcontractor: ['SC-01 Piling & Shoring', 'Innovo (in-house)'] },
    { logType: 'MS', category: [category] },
    { logType: 'MS', from: '2025-11-01', to: '2026-01-31' },
    { logType: 'MS', from: '2026-03-01' },
  ];
}

describe('portfolio KPIs from KPI digests (ADR-0030)', () => {
  it.each(filtersOf())('equal the answer from the rows for %j', async (filters) => {
    const world = worldOf();
    const kpis = await world.portfolioKpis.execute({ visibleProjectIds: VISIBLE, filters });
    if (filters.logType !== 'AB') expect(kpis.tiles.total).toBeGreaterThan(0);
    expect(kpis).toEqual(await referencePortfolioKpis(await scopeOf(world), filters));
  });

  it('read the stored digests when no filter is set, and one project log at a time with a filter', async () => {
    const world = worldOf();
    const stored = vi.spyOn(world.ports.reader, 'loadKpiDigests');
    const one = vi.spyOn(world.ports.reader, 'loadProjectRows');
    const many = vi.spyOn(world.ports.reader, 'loadProjectsRows');
    await world.portfolioKpis.execute({ visibleProjectIds: VISIBLE, filters: { logType: 'MS' } });
    expect(stored).toHaveBeenCalledWith(['p1', 'p2', 'p3'], 'MS');
    expect(one).not.toHaveBeenCalled();
    stored.mockClear();
    await world.portfolioKpis.execute({ visibleProjectIds: VISIBLE, filters: { logType: 'MS', from: '2026-09-01' } });
    expect(stored).not.toHaveBeenCalled();
    expect(one.mock.calls.map((c) => c[0])).toEqual(['p1', 'p2', 'p3']);
    expect(many).not.toHaveBeenCalled();
  });
});

describe('subcontractor pages from KPI digests (ADR-0030)', () => {
  it.each(filtersOf())('the directory, every profile and every logs page equal the answer from the rows for %j', async (filters) => {
    const world = worldOf();
    const scope = await scopeOf(world);
    const request = { visibleProjectIds: VISIBLE, query: filters };
    const directory = await world.subcontractors.execute(request);
    expect(directory).toEqual(await referenceSubcontractorDirectory(scope, filters));
    for (const key of [...directory.items.map((s) => s.key), 'nobody at all']) {
      const expected = await referenceSubcontractorProfile(scope, key, filters);
      const profile = world.subcontractor.execute(key, request);
      if (expected === null) await expect(profile).rejects.toBeInstanceOf(SubcontractorNotFoundError);
      else expect(await profile).toEqual(expected);
      const expectedLogs = await referenceSubcontractorLogs(scope, key, filters);
      const logs = world.subcontractorLogs.execute(key, request);
      if (expectedLogs === null) await expect(logs).rejects.toBeInstanceOf(SubcontractorNotFoundError);
      else expect(await logs).toEqual(expectedLogs);
    }
  });
});
