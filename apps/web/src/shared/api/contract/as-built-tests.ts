import { describe, expect, it } from 'vitest';
import { expectProblem, genericLogFile, logFile, type Clients } from './helpers';

/**
 * As Built, the third log (D41, ADR-0015): an "AB Log" file with the Shop Drawing columns, imported into its own project
 * and always viewed on its own (D40). The project is created here (`ctr-ab`), so the other tests are not affected.
 */
export function describeAsBuilt(clients: Clients): void {
  const { admin } = clients;
  const CODE = 'ctr-ab';
  const AB = { logType: 'AB' } as const;
  let projectId = '';

  describe('As Built log (D41)', () => {
    it('recognises an As Built file by its sheet and imports it as its own log', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: CODE, logType: 'AB' }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      expect(analysis).toMatchObject({ format: 'UNIFIED', logType: 'AB' });
      expect(analysis.sheets.filter((s) => s.used).map((s) => s.name)).toEqual(['AB Log']);
      const run = await admin.commitImport(analysis.uploadId, {
        logType: 'AB',
        projectCode: CODE,
        projectName: 'As Built Project',
      });
      expect(run).toMatchObject({ logType: 'AB', createdProject: true });
      expect(run.status).toMatch(/SUCCEEDED/);
      projectId = run.projectId ?? '';
      const project = await admin.getProject(projectId);
      expect(project.sourceFiles.AB?.status).toBe('ACTIVE');
      expect(project.sourceFiles.SD).toBeNull();
      expect(project.sourceFiles.MS).toBeNull();
    });

    it('lists As Built rows with the Shop Drawing columns, counted on their own', async () => {
      const page = await admin.listSubmittals(projectId, { ...AB, pageSize: 200 });
      expect(page.total).toBeGreaterThan(0);
      for (const row of page.items) {
        expect(row.logType).toBe('AB');
        if (row.logType === 'AB') expect(row).toHaveProperty('location2');
      }
      const kpis = await admin.getKpis(projectId, AB);
      expect(kpis.tiles.total).toBe(page.total);
      expect(kpis.byLocation2.length).toBeGreaterThan(0);
      expect((await admin.getKpis(projectId, { logType: 'SD' })).tiles.total).toBe(0);
      const towerA = await admin.listSubmittals(projectId, { ...AB, location2: ['Tower A'] });
      expect(towerA.total).toBeGreaterThan(0);
    });

    it('shows per-log filter options and project list figures', async () => {
      const ab = await admin.getFilterOptions(projectId, 'AB');
      expect(ab.location2.length).toBeGreaterThan(0);
      expect(ab.subcontractors.length).toBeGreaterThan(0);
      expect((await admin.getFilterOptions(projectId, 'SD')).subcontractors).toEqual([]);
      // Across the projects, in one request: at least what this project has.
      const all = await admin.getPortfolioFilterOptions('AB');
      expect(all.location2).toEqual(expect.arrayContaining(ab.location2));
      const row = (await admin.listProjects('AB')).items.find((p) => p.id === projectId);
      expect(row).toMatchObject({ logType: 'AB', logTypes: ['AB'] });
      expect(row?.total).toBeGreaterThan(0);
      const sdRow = (await admin.listProjects()).items.find((p) => p.id === projectId);
      expect(sdRow).toMatchObject({ logType: 'SD', total: 0 });
    });

    it('refuses an old-format file imported as As Built (there is no legacy As Built log)', async () => {
      const analysis = await admin.analyseUpload(genericLogFile());
      if (analysis.outcome !== 'MAPPING_REQUIRED')
        throw new Error(`expected MAPPING_REQUIRED, got ${analysis.outcome}`);
      await expectProblem(
        admin.commitImport(analysis.uploadId, { logType: 'AB', projectCode: CODE }),
        400,
        'VALIDATION_FAILED',
        'LEGACY_AS_BUILT',
      );
    });
  });
}
