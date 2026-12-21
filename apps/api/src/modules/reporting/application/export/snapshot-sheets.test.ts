import { describe, expect, it } from 'vitest';
import { createWorld, msSampleRows, must, projectOf } from '../reporting.fixture';
import { closingLines, snapshotMeta, snapshotSheets, summaryRows } from './snapshot-sheets';

const closedSnapshot = async () => {
  const world = createWorld('2026-10-19');
  world.add(projectOf('i128'), msSampleRows());
  await world.close.execute({ projectId: 'i128', month: '2026-09', closedById: 'user-admin' });
  await world.exporter.execute({ projectId: 'i128', month: '2026-09', format: 'pdf', logType: 'MS' });
  return must(world.printed[0]).snapshot;
};

describe('the summary of a closed month', () => {
  it('names the business day it was closed, not the day in UTC', async () => {
    const snapshot = await closedSnapshot();
    // Frozen at 00:20 in Dubai: still the evening before in UTC.
    const lines = closingLines({ ...snapshot, trigger: 'BASELINE', closedAt: '2026-10-05T20:20:00.000Z' }, '2026-10-06');
    expect(lines.find((l) => l.label === 'Note')?.value).toBe('Reconstructed at go-live from the log as it was on 6 Oct 2026.');
    expect(lines.find((l) => l.label === 'Closed')?.value).toEqual(new Date('2026-10-05T20:20:00.000Z'));
    expect(lines.find((l) => l.label === 'Version')?.value).toBe(`${snapshot.version} (reconstructed at go-live)`);
  });

  it('heads the workbook with the project, log, month, closing and the times as real dates', async () => {
    const snapshot = await closedSnapshot();
    const exportedAt = new Date('2026-10-19T08:00:00.000Z');
    const meta = snapshotMeta({ code: 'i128', name: 'Tower' }, snapshot, '2026-10-01', exportedAt);
    expect(meta.slice(0, 3)).toEqual([
      { label: 'Project', value: 'i128 – Tower' },
      { label: 'Log', value: 'Materials' },
      { label: 'Period', value: 'September 2026' },
    ]);
    expect(meta.find((l) => l.label === 'Exported')?.value).toEqual(exportedAt);
    const saved = snapshot.kpis.fileLastSavedAt;
    expect(meta.find((l) => l.label === 'Excel last saved')?.value).toEqual(saved === null ? 'No file in use' : new Date(saved));
  });

  it('writes the frozen rates as fractions next to their counts, never recomputed', async () => {
    const snapshot = await closedSnapshot();
    const { tiles, bases } = snapshot.kpis;
    const rows = summaryRows(snapshot);
    expect(rows[0]).toEqual(['Total submittals', null, tiles.total, null]);
    expect(rows[1]).toEqual(['Approved (A+B)', tiles.approved.rate ?? '–', tiles.approved.count, tiles.total]);
    expect(rows[4]).toEqual(['Overdue w/ consultant', tiles.overdue.rate ?? '–', tiles.overdue.count, bases.withConsultant]);
    const [summary, subcontractors, progress] = snapshotSheets(snapshot, []);
    expect(summary?.layout).toBe('summary');
    expect(subcontractors?.rows.map((r) => r[6])).toEqual(snapshot.subcontractors.map((s) => s.approvalRate ?? '–'));
    expect(progress?.rows[0]?.[0]).toEqual(new Date(`${must(snapshot.monthlyProgress.months[0]).month}-01T00:00:00.000Z`));
  });
});
