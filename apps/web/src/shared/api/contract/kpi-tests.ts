import { describe, expect, it } from 'vitest';
import { expectProblem, MS, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

/** Counted by hand in packages/importer/src/fixtures/ms-sample-data.ts: MS-ID-0030 rev 1, MS-VT-0033 rev 1 and MS-LAN-0035 rev 0. */
const SEPTEMBER_LATEST_ROWS = 3;

/** KPIs of the Material sample must equal the fixture, with the rates the summaries show (docs/05 section 5 and 10.9). */
export function describeKpis(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, viewer } = clients;
  const expected = target.expected.kpis;

  describe('project KPIs (Material sample, report date of the fixture)', () => {
    it('matches the template Dashboard numbers', async () => {
      const kpis = await viewer.getKpis(shared.projectId, MS);
      expect(kpis.reportDate).toBe(target.reportDate);
      expect(kpis.tiles.total).toBe(expected.total);
      expect(kpis.tiles.approved.count).toBe(expected.approved);
      expect(kpis.tiles.underReview.count).toBe(expected.underReview);
      expect(kpis.tiles.reviseOrRejected.count).toBe(expected.reviseOrRejected);
      expect(kpis.tiles.overdue.count).toBe(expected.overdue);
      expect(kpis.tiles.lateVsPlan.count).toBe(expected.lateVsPlan);
      expect(kpis.approvalRate).toBeCloseTo(expected.approvalRate, 6);
      expect(kpis.scope.projectIds).toEqual([shared.projectId]);
    });

    it('carries unrounded rates next to the counts, with their bases', async () => {
      const { tiles, bases } = await viewer.getKpis(shared.projectId, MS);
      expect(tiles.approved.rate).toBeCloseTo(expected.approved / expected.total, 9);
      expect(tiles.underReview.rate).toBeCloseTo(expected.underReview / expected.total, 9);
      expect(tiles.reviseOrRejected.rate).toBeCloseTo(
        expected.reviseOrRejected / expected.total,
        9,
      );
      expect(bases.total).toBe(expected.total);
      expect(tiles.overdue.rate).toBeCloseTo(expected.overdue / bases.withConsultant, 9);
      expect(tiles.lateVsPlan.rate).toBeCloseTo(expected.lateVsPlan / bases.notSubmitted, 9);
      expect(bases.notSubmitted).toBe(target.expected.latestStatusCounts.NS);
    });

    it('counts statuses and revision states as the fixture says', async () => {
      const kpis = await viewer.getKpis(shared.projectId, MS);
      expect(kpis.statusCounts).toMatchObject(target.expected.latestStatusCounts);
      expect(kpis.revisionStates).toEqual(target.expected.revisionStates);
      expect(kpis.statusDistribution.map((s) => s.status)).toEqual(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
    });

    it('compares the rejection rate with the project target', async () => {
      const { rejection } = await viewer.getKpis(shared.projectId, MS);
      expect(rejection.rate).toBeCloseTo(expected.reviseOrRejected / expected.total, 9);
      expect(rejection.target).toBe(0.1);
      // 3 of 40 = 7.5 % against the 10 % target.
      expect(rejection.met).toBe(true);
    });

    it('reports 12 months of progress with the cumulative approval rate (all revisions)', async () => {
      const { monthlyProgress } = await viewer.getKpis(shared.projectId, MS);
      expect(monthlyProgress.months).toHaveLength(12);
      for (const want of target.expected.monthlyProgress) {
        const got = monthlyProgress.months.find((m) => m.month === want.month);
        expect(got?.submitted, want.month).toBe(want.submitted);
        expect(got?.approved, want.month).toBe(want.approved);
        expect(got?.cumulativeApprovalRate ?? 0, want.month).toBeCloseTo(
          want.cumulativeApprovalRate,
          3,
        );
      }
    });

    it('breaks down by discipline, group and subcontractor; Location 2 is Shop Drawing template only', async () => {
      const kpis = await viewer.getKpis(shared.projectId, MS);
      expect(kpis.byDiscipline.reduce((sum, b) => sum + b.total, 0)).toBe(expected.total);
      expect(kpis.bySubcontractor.reduce((sum, b) => sum + b.total, 0)).toBe(expected.total);
      expect(kpis.subcontractors.reduce((sum, s) => sum + s.total, 0)).toBe(expected.total);
      expect(kpis.byLocation2).toEqual([]);
      expect(kpis).not.toHaveProperty('byLogType');
    });

    it('takes exactly one log type, Shop Drawings when absent (D40)', async () => {
      const kpis = await viewer.getKpis(shared.projectId, MS);
      expect(kpis.scope.filters).toMatchObject({ logType: 'MS' });
      // The project has only a Material log: its Shop Drawing and As Built views are empty, never combined.
      expect((await viewer.getKpis(shared.projectId, { logType: 'SD' })).tiles.total).toBe(0);
      expect((await viewer.getKpis(shared.projectId, { logType: 'AB' })).tiles.total).toBe(0);
      const url = `${target.baseUrl}/projects/${shared.projectId}/kpis`;
      const absent = await fetch(url, { headers: target.roles.viewer });
      expect((await absent.json()).scope.filters.logType).toBe('SD');
      for (const query of ['logType=SD,MS', 'logType=SD&logType=MS', 'logType=MEP']) {
        const response = await fetch(`${url}?${query}`, { headers: target.roles.viewer });
        expect(response.status, query).toBe(400);
      }
    });

    it('filters the KPIs with the dashboard filters and rejects bad ones', async () => {
      const firstBar = (await viewer.getKpis(shared.projectId, MS)).byDiscipline[0];
      const one = await viewer.getKpis(shared.projectId, {
        logType: 'MS',
        discipline: [firstBar?.label ?? ''],
      });
      expect(one.tiles.total).toBe(firstBar?.total);
      const ranged = await viewer.getKpis(shared.projectId, {
        logType: 'MS',
        from: '2026-09-01',
        to: '2026-09-30',
      });
      // Latest rows whose Date Submitted (Planned Submission Date when not submitted) is in September 2026 (D5).
      expect(ranged.tiles.total).toBe(SEPTEMBER_LATEST_ROWS);
      await expectProblem(
        viewer.getKpis(shared.projectId, { logType: 'MS', location1: ['P01'] }),
        400,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('portfolio KPIs', () => {
    it('sums counts across projects and recomputes the rates', async () => {
      const [a, b, both] = await Promise.all([
        viewer.getKpis(shared.projectId, MS),
        viewer.getKpis(shared.otherProjectId, MS),
        viewer.getPortfolioKpis({
          logType: 'MS',
          projectIds: [shared.projectId, shared.otherProjectId],
        }),
      ]);
      expect(both.tiles.total).toBe(a.tiles.total + b.tiles.total);
      expect(both.tiles.approved.count).toBe(a.tiles.approved.count + b.tiles.approved.count);
      expect(both.tiles.approved.rate).toBeCloseTo(
        (a.tiles.approved.count + b.tiles.approved.count) / both.tiles.total,
        9,
      );
      expect(both.byProject.map((p) => p.projectId).sort()).toEqual(
        [shared.projectId, shared.otherProjectId].sort(),
      );
      expect(both.byProject.reduce((sum, p) => sum + p.tiles.total, 0)).toBe(both.tiles.total);
    });

    it('ignores project ids the caller cannot see without an error', async () => {
      const kpis = await viewer.getPortfolioKpis({
        logType: 'MS',
        projectIds: [shared.projectId, 'not-mine'],
      });
      expect(kpis.scope.projectIds).toEqual([shared.projectId]);
      expect(
        (await admin.getPortfolioKpis({ logType: 'MS', projectIds: ['not-mine'] })).tiles.total,
      ).toBe(0);
    });

    it('lists the register across projects', async () => {
      const page = await viewer.listPortfolioSubmittals({
        logType: 'MS',
        projectIds: [shared.projectId, shared.otherProjectId],
        pageSize: 200,
      });
      const kpis = await viewer.getPortfolioKpis({
        logType: 'MS',
        projectIds: [shared.projectId, shared.otherProjectId],
      });
      expect(page.total).toBe(kpis.tiles.total);
      expect(new Set(page.items.map((s) => s.projectId))).toEqual(
        new Set([shared.projectId, shared.otherProjectId]),
      );
    });
  });
}
