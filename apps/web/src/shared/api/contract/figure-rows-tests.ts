import type { KpiSummary, PortfolioSubmittalQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { logFile, type Clients, type Shared, type WorkbookOptions } from './helpers';

type Narrow = Omit<PortfolioSubmittalQuery, 'logType' | 'sort'>;

/** What the pages open in the register for each figure of a summary, next to the number the figure shows. */
function figuresOf(kpis: KpiSummary): { what: string; count: number; filter: Narrow }[] {
  const { tiles } = kpis;
  const bars = (key: 'discipline' | 'group' | 'category' | 'location2', list: readonly { label: string; total: number }[]) =>
    list.map((b) => ({ what: `${key} ${b.label}`, count: b.total, filter: { [key]: [b.label] } }));
  return [
    { what: 'total', count: tiles.total, filter: {} },
    { what: 'approved', count: tiles.approved.count, filter: { status: ['A', 'B'] } },
    { what: 'under review', count: tiles.underReview.count, filter: { status: ['UR'] } },
    { what: 'rejected', count: tiles.reviseOrRejected.count, filter: { status: ['C', 'D'] } },
    { what: 'overdue', count: tiles.overdue.count, filter: { overdue: true } },
    { what: 'late vs plan', count: tiles.lateVsPlan.count, filter: { lateVsPlan: true } },
    ...kpis.statusDistribution.map((s) => ({ what: `status ${s.status}`, count: s.count, filter: { status: [s.status] } })),
    ...bars('discipline', kpis.byDiscipline),
    ...bars('group', kpis.statusByGroup.map((g) => ({ label: g.group, total: g.total }))),
    ...bars('category', kpis.byCategory),
    ...bars('location2', kpis.byLocation2),
  ];
}

/** A figure that can be clicked shows its own rows: the register counts exactly what the figure counts. */
export function describeFigureRows(clients: Clients, shared: Shared): void {
  const { admin, viewer } = clients;
  const CODE = 'ctr-fig';

  describe('every figure opens its rows', () => {
    it('in a Shop Drawing log, also for values with a comma, unknown ones and blank ones', async () => {
      const edit: WorkbookOptions['edit'] = (rows) =>
        rows.map((r, i) => {
          const location2 = [null, 'Tower A, East', '100%2C'][i % 4];
          return location2 === undefined ? r : { ...r, fields: { ...r.fields, location2 } };
        });
      const analysis = await admin.analyseUpload(logFile({ code: CODE, logType: 'SD', edit }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const run = await admin.commitImport(analysis.uploadId, { logType: 'SD', projectCode: CODE, projectName: 'Figures Project' });
      const projectId = run.projectId ?? '';
      const figures = figuresOf(await admin.getKpis(projectId, { logType: 'SD' }));
      expect(figures.map((f) => f.what)).toEqual(expect.arrayContaining(['location2 Tower A, East', 'location2 100%2C', 'location2 (not set)']));
      for (const { what, count, filter } of figures) {
        const page = await admin.listSubmittals(projectId, { ...filter, logType: 'SD', pageSize: 1 });
        expect(page.total, what).toBe(count);
      }
    });

    it('across projects, where each row is counted with its own project settings', async () => {
      const projectIds = [shared.projectId, shared.otherProjectId];
      const figures = figuresOf(await viewer.getPortfolioKpis({ logType: 'MS', projectIds }));
      for (const { what, count, filter } of figures) {
        const page = await viewer.listPortfolioSubmittals({ ...filter, projectIds, logType: 'MS', pageSize: 1 });
        expect(page.total, what).toBe(count);
      }
    });
  });
}
