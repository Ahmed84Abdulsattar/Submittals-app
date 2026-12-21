import { describe, expect, it } from 'vitest';
import {
  expectProblem,
  importLog,
  logFile,
  MS,
  OTHER_CODE,
  PROJECT_CODE,
  settled,
  textFile,
  type Clients,
  type Shared,
} from './helpers';
import type { ContractTarget } from './target';

/** Import (D30) of a new project, its members, refused files, a run and its polling. */
export function describeSync(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, engineer, viewer } = clients;
  const nonAdminIds = async () =>
    (await admin.listUsers()).items.filter((u) => u.role !== 'ADMIN').map((u) => u.id);

  describe('import and project members', () => {
    it('creates the project of an unknown Project Code on import, ACTIVE, and answers with the run', async () => {
      const run = await importLog(admin, logFile());
      const done = await settled(admin, run.projectId ?? '', run);
      expect(run.projectId).not.toBeNull();
      expect(done.status).toMatch(/SUCCEEDED/);
      expect(done.createdProject).toBe(true);
      expect(done.counts.new).toBe(target.expected.rows);
      shared.projectId = run.projectId ?? '';
      const project = await admin.getProject(shared.projectId);
      expect(project.status).toBe('ACTIVE');
      expect(project.code).toBe(PROJECT_CODE);
      expect(project.reviewDaysRev0).toBe(14);
      expect(project.sourceFiles.MS?.status).toBe('ACTIVE');
    });

    it('keeps a project away from users who are not its members', async () => {
      await expectProblem(viewer.getProject(shared.projectId), 404, 'NOT_FOUND');
      expect((await viewer.listProjects()).items.some((p) => p.id === shared.projectId)).toBe(
        false,
      );
      expect((await admin.listProjects()).items.some((p) => p.id === shared.projectId)).toBe(true);
    });

    it('lets only an admin assign users', async () => {
      await expectProblem(
        engineer.setProjectMembers(shared.projectId, { userIds: [] }),
        403,
        'FORBIDDEN',
      );
      const project = await admin.setProjectMembers(shared.projectId, {
        userIds: await nonAdminIds(),
      });
      expect(project.memberIds.length).toBeGreaterThan(0);
      expect((await viewer.getProject(shared.projectId)).code).toBe(PROJECT_CODE);
      expect(
        (await viewer.listPortfolioProjects()).items.some((p) => p.id === shared.projectId),
      ).toBe(true);
    });

    it('answers 404 for a project the caller cannot see, never 403', async () => {
      await expectProblem(viewer.getProject('does-not-exist'), 404, 'NOT_FOUND');
      await expectProblem(viewer.listSubmittals('does-not-exist', MS), 404, 'NOT_FOUND');
    });

    it('refuses an analysis from a viewer', async () => {
      await expectProblem(viewer.analyseUpload(logFile()), 403, 'FORBIDDEN');
    });
  });

  describe('refused files', () => {
    it('refuses a file that is not a workbook at the analysis and keeps the last good data', async () => {
      const before = await admin.getKpis(shared.projectId, MS);
      expect(await admin.analyseUpload(textFile())).toMatchObject({
        outcome: 'REFUSED',
        code: 'NOT_XLSX',
      });
      expect((await admin.getKpis(shared.projectId, MS)).tiles).toEqual(before.tiles);
    });

    it('refuses a file whose Project Code (C4) is another project', async () => {
      await expectProblem(
        importLog(admin, logFile({ code: 'someone-else' }), { projectCode: PROJECT_CODE }),
        422,
        'IMPORT_FILE_INVALID',
        'PROJECT_CODE_MISMATCH',
      );
    });

    it('refuses a Shop Drawing file committed as Material', async () => {
      await expectProblem(
        importLog(admin, logFile({ logType: 'SD' }), { logType: 'MS' }),
        422,
        'IMPORT_FILE_INVALID',
        'SHEET_NOT_FOUND',
      );
    });
  });

  describe('runs', () => {
    it('applies an import that removes many rows at once (the Import is the confirmation), and the full log restores it', async () => {
      const smaller = await settled(
        admin,
        shared.projectId,
        await importLog(engineer, logFile({ edit: (rows) => rows.slice(0, 14) })),
      );
      expect(smaller.status).toMatch(/SUCCEEDED/);
      expect(smaller.holds).toEqual([]);
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBeLessThan(
        target.expected.kpis.total,
      );
      const restored = await settled(admin, shared.projectId, await importLog(admin, logFile()));
      expect(restored.status).toMatch(/SUCCEEDED/);
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBe(
        target.expected.kpis.total,
      );
    });

    it('lists the source files and reads one run', async () => {
      const files = await admin.listSourceFiles(shared.projectId);
      const active = files.items.find((f) => f.logType === 'MS' && f.status === 'ACTIVE');
      expect(active).toBeDefined();
      const runId = active?.lastSyncRunId ?? '';
      expect((await admin.getSyncRun(shared.projectId, runId)).id).toBe(runId);
      await expectProblem(admin.getSyncRun(shared.projectId, 'nope'), 404, 'NOT_FOUND');
    });

    it('creates a second project for the portfolio sums', async () => {
      const run = await importLog(
        admin,
        logFile({ code: OTHER_CODE, edit: (rows) => rows.slice(0, 20) }),
      );
      shared.otherProjectId = run.projectId ?? '';
      await admin.setProjectMembers(shared.otherProjectId, { userIds: await nonAdminIds() });
      expect((await admin.getProject(shared.otherProjectId)).status).toBe('ACTIVE');
    });
  });
}
