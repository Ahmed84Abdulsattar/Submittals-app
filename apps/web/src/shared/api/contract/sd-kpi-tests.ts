import { describe, expect, it } from 'vitest';
import { logFile, type Clients } from './helpers';
import type { ContractTarget } from './target';

/**
 * KPIs of the synthetic Shop Drawing log must equal docs/data/fixtures/sd-synthetic-expected.json, in a project of its
 * own (`ctr-sd`), with the review days of its header (Rev 0 = 14, resubmission = 7).
 */
export function describeShopDrawingKpis(clients: Clients, target: ContractTarget): void {
  const { admin } = clients;
  const expected = target.expectedShopDrawings;
  const CODE = 'ctr-sd';
  let projectId = '';

  describe('project KPIs (synthetic Shop Drawing log, report date of the fixture)', () => {
    it('imports the log with its review days per project', async () => {
      const file = logFile({ code: CODE, logType: 'SD', reviewDays: expected.reviewDays });
      const analysis = await admin.analyseUpload(file);
      if (analysis.outcome !== 'READY') throw new TypeError(`expected READY, got ${analysis.outcome}`);
      const run = await admin.commitImport(analysis.uploadId, { logType: 'SD', projectCode: CODE, projectName: 'Shop Drawing Project' });
      projectId = run.projectId ?? '';
      const project = await admin.getProject(projectId);
      expect([project.reviewDaysRev0, project.reviewDaysResubmission]).toEqual([expected.reviewDays.rev0, expected.reviewDays.resubmission]);
    });

    it('matches the fixture numbers', async () => {
      const kpis = await admin.getKpis(projectId, { logType: 'SD' });
      expect(kpis.reportDate).toBe(target.reportDate);
      expect({
        total: kpis.tiles.total,
        approved: kpis.tiles.approved.count,
        underReview: kpis.tiles.underReview.count,
        reviseOrRejected: kpis.tiles.reviseOrRejected.count,
        overdue: kpis.tiles.overdue.count,
        lateVsPlan: kpis.tiles.lateVsPlan.count,
      }).toEqual({ ...expected.kpis, approvalRate: undefined });
      expect(kpis.approvalRate).toBeCloseTo(expected.kpis.approvalRate, 4);
      expect(kpis.statusCounts).toMatchObject(expected.latestStatusCounts);
      expect(kpis.revisionStates).toEqual(expected.revisionStates);
    });

    it('breaks the Shop Drawing log down by Location 2 as well', async () => {
      const kpis = await admin.getKpis(projectId, { logType: 'SD' });
      expect(kpis.byLocation2.length).toBeGreaterThan(0);
      expect(kpis.byDiscipline.reduce((sum, b) => sum + b.total, 0)).toBe(expected.kpis.total);
    });
  });
}
