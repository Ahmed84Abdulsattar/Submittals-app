import type { PackageBreakdown } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, logFile, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

const COUNTS = ['total', 'approved', 'underReview', 'reviseOrRejected', 'overdue', 'lateVsPlan'] as const;

/** Packages (Location 1, ADR-0023) of a project of their own (`ctr-pkg`, the synthetic Shop Drawing log). */
export function describePackages(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, viewer } = clients;
  const CODE = 'ctr-pkg';
  let projectId = '';

  /** Every count of the packages added up, next to the project KPIs of the same log. */
  async function expectToAddUp(data: PackageBreakdown): Promise<void> {
    const { tiles } = await admin.getKpis(projectId, { logType: data.logType });
    const project = {
      total: tiles.total,
      approved: tiles.approved.count,
      underReview: tiles.underReview.count,
      reviseOrRejected: tiles.reviseOrRejected.count,
      overdue: tiles.overdue.count,
      lateVsPlan: tiles.lateVsPlan.count,
    };
    for (const key of COUNTS) expect(data.packages.reduce((sum, p) => sum + p[key], 0), key).toBe(project[key]);
    expect(data.totals).toEqual({ ...project, approvalRate: tiles.approved.rate });
  }

  describe('packages (ADR-0023)', () => {
    it('splits one log by Location 1, the blank ones in one group, and adds up to the project KPIs', async () => {
      // Every fourth row of the log loses its Location 1: those submittals must still be counted.
      const file = logFile({
        code: CODE,
        logType: 'SD',
        edit: (rows) => rows.map((r, i) => (i % 4 === 0 ? { ...r, fields: { ...r.fields, location1: null } } : r)),
      });
      const analysis = await admin.analyseUpload(file);
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const run = await admin.commitImport(analysis.uploadId, { logType: 'SD', projectCode: CODE, projectName: 'Packages Project' });
      projectId = run.projectId ?? '';
      const data = await admin.getPackages(projectId, 'SD');
      expect(data).toMatchObject({ projectId, logType: 'SD', hasPackages: true });
      expect(data.fileLastSavedAt).toBe((await admin.getKpis(projectId, { logType: 'SD' })).fileLastSavedAt);
      expect(data.packages.length).toBeGreaterThan(2);
      expect(data.packages.at(-1)?.key).toBe('(not set)');
      await expectToAddUp(data);
    });

    it('a package and the blank group open their own submittals in the register', async () => {
      const { packages } = await admin.getPackages(projectId, 'SD');
      for (const p of [packages[0], packages.at(-1)]) {
        const page = await admin.listSubmittals(projectId, { logType: 'SD', location1: [p?.name ?? ''], pageSize: 200 });
        expect(page.items).toHaveLength(p?.total ?? -1);
      }
    });

    it('is one log at a time, and says that the Material log has no packages', async () => {
      expect((await admin.getPackages(projectId, 'AB')).packages).toEqual([]);
      const material = await viewer.getPackages(shared.projectId, 'MS');
      expect(material).toMatchObject({ hasPackages: false, packages: [] });
      expect(material.totals.total).toBeGreaterThan(0);
      for (const query of ['logType=SD,MS', 'location1=P01']) {
        const url = `${target.baseUrl}/projects/${shared.projectId}/packages?${query}`;
        expect((await fetch(url, { headers: target.roles.viewer })).status, query).toBe(400);
      }
    });

    it('hides a project the caller cannot see', async () => {
      await expectProblem(viewer.getPackages('no-such-project', 'SD'), 404, 'NOT_FOUND');
    });
  });
}
