import { describe, expect, it } from 'vitest';
import { createWorld, must, projectOf, row } from './reporting.fixture';

const submitted = { dateSubmitted: '2026-10-01' } as const;
const approved = { dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'A' } as const;

function sdWorld() {
  const world = createWorld();
  const entry = world.add(projectOf('p1'), [
    row({ submittalRef: 'R-1', location1: 'P01', ...approved }),
    row({ submittalRef: 'R-2', location1: 'P01', ...submitted, overdueDays: 4 }),
    row({ submittalRef: 'R-3', location1: null, ...submitted }),
    row({ submittalRef: 'R-4', location1: 'P02', ...approved, retired: true }),
    row({ submittalRef: 'R-5', logType: 'AB', location1: 'Podium', ...submitted }),
  ]);
  return { world, entry };
}

describe('GetProjectPackages (ADR-0023)', () => {
  it('answers the packages of one log; they add up to the project KPIs, blank Location 1 included', async () => {
    const { world } = sdWorld();
    const answer = await world.packages.execute('p1', 'SD');
    expect(answer).toMatchObject({ projectId: 'p1', logType: 'SD', reportDate: '2026-10-19', hasPackages: true });
    expect(answer.packages.map((p) => [p.name, p.total, p.approvalRate])).toEqual([['P01', 2, 0.5], ['(not set)', 1, 0]]);
    const { tiles } = await world.kpis.execute('p1', { logType: 'SD' });
    expect(answer.packages.reduce((sum, p) => sum + p.total, 0)).toBe(tiles.total);
    expect(answer.packages.reduce((sum, p) => sum + p.overdue, 0)).toBe(tiles.overdue.count);
    expect(answer.totals).toMatchObject({ total: tiles.total, approvalRate: tiles.approved.rate });
    expect((await world.packages.execute('p1', 'AB')).packages.map((p) => p.name)).toEqual(['Podium']);
  });

  it('uses the corrected Location 1', async () => {
    const { world, entry } = sdWorld();
    entry.corrections = [
      {
        id: 'c1', rowKey: must(entry.rows[2]).rowKey, field: 'location1', excelValue: null, correctedValue: 'P01',
        reason: 'Left blank in the log', status: 'ACTIVE', correctedBy: 'tm', correctedAt: '2026-10-10T08:00:00.000Z',
        conflictExcelValue: null, resolution: null,
      },
    ];
    expect((await world.packages.execute('p1', 'SD')).packages.map((p) => [p.name, p.total])).toEqual([['P01', 3]]);
  });

  it('says that the Material log has no packages, with its totals and the time the file was saved', async () => {
    const world = createWorld();
    world.add(projectOf('p1'));
    const answer = await world.packages.execute('p1', 'MS');
    expect(answer).toMatchObject({ hasPackages: false, packages: [], fileLastSavedAt: '2026-10-18T09:00:00.000Z' });
    expect(answer.totals.total).toBe((await world.kpis.execute('p1', { logType: 'MS' })).tiles.total);
  });

  it('answers not found for an unknown project', async () => {
    await expect(sdWorld().world.packages.execute('nope', 'SD')).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
  });
});
