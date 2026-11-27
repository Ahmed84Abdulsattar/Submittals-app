import { describe, expect, it } from 'vitest';
import {
  expectProblem,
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

/** Upload (202 + polling), project creation from an unknown code, idempotency, rejections and holds. */
export function describeSync(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, engineer, viewer } = clients;

  describe('upload and project approval', () => {
    it('creates a PENDING project from an unknown Project Code and answers 202', async () => {
      const run = await admin.uploadLogFile(null, logFile());
      const done = await settled(admin, run.projectId ?? '', run);
      expect(run.projectId).not.toBeNull();
      expect(done.status).toMatch(/SUCCEEDED/);
      expect(done.createdProject).toBe(true);
      expect(done.counts.new).toBe(target.expected.rows);
      shared.projectId = run.projectId ?? '';
      const project = await admin.getProject(shared.projectId);
      expect(project.status).toBe('PENDING');
      expect(project.code).toBe(PROJECT_CODE);
      expect(project.reviewDaysRev0).toBe(14);
      expect(project.sourceFiles.MS?.status).toBe('ACTIVE');
    });

    it('keeps a pending project away from everyone but admins and out of the portfolio', async () => {
      await expectProblem(viewer.getProject(shared.projectId), 404, 'NOT_FOUND');
      expect((await viewer.listProjects()).items.some((p) => p.id === shared.projectId)).toBe(
        false,
      );
      expect((await admin.listProjects()).items.some((p) => p.id === shared.projectId)).toBe(true);
      expect(
        (await admin.listPortfolioProjects()).items.some((p) => p.id === shared.projectId),
      ).toBe(false);
      const kpis = await admin.getPortfolioKpis({ logType: 'MS', projectIds: [shared.projectId] });
      expect(kpis.tiles.total).toBe(0);
    });

    it('lets only an admin approve a project and assign users', async () => {
      await expectProblem(
        engineer.approveProject(shared.projectId, { userIds: [] }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        admin.approveProject(shared.projectId, { userIds: ['nobody'] }),
        400,
        'VALIDATION_FAILED',
      );
      const users = (await admin.listUsers()).items;
      const approved = await admin.approveProject(shared.projectId, {
        userIds: users.filter((u) => u.role !== 'ADMIN').map((u) => u.id),
      });
      expect(approved.status).toBe('ACTIVE');
      expect(approved.memberIds.length).toBeGreaterThan(0);
      await expectProblem(admin.approveProject(shared.projectId, { userIds: [] }), 409, 'CONFLICT');
      expect((await viewer.getProject(shared.projectId)).code).toBe(PROJECT_CODE);
      expect(
        (await admin.listPortfolioProjects()).items.some((p) => p.id === shared.projectId),
      ).toBe(true);
    });

    it('answers 404 for a project the caller cannot see, never 403', async () => {
      await expectProblem(viewer.getProject('does-not-exist'), 404, 'NOT_FOUND');
      await expectProblem(viewer.listSubmittals('does-not-exist', MS), 404, 'NOT_FOUND');
    });

    it('refuses an upload from a viewer', async () => {
      await expectProblem(viewer.uploadLogFile(shared.projectId, logFile()), 403, 'FORBIDDEN');
    });
  });

  describe('idempotent upload and rejected files', () => {
    it('returns the previous run for the same file bytes and changes nothing', async () => {
      const before = await admin.listSyncRuns(shared.projectId);
      const again = await admin.uploadLogFile(shared.projectId, logFile());
      const after = await admin.listSyncRuns(shared.projectId);
      expect(again.id).toBe(before.items[0]?.id);
      expect(after.total).toBe(before.total);
      expect(again.counts.new).toBeGreaterThan(0);
    });

    it('rejects a file that is not a workbook with 422 IMPORT_FILE_INVALID and keeps the last good data', async () => {
      const before = await admin.getKpis(shared.projectId, MS);
      await expectProblem(
        admin.uploadLogFile(shared.projectId, textFile()),
        422,
        'IMPORT_FILE_INVALID',
        'NOT_XLSX',
      );
      expect((await admin.getKpis(shared.projectId, MS)).tiles).toEqual(before.tiles);
    });

    it('rejects a file whose Project Code (C4) is another project', async () => {
      await expectProblem(
        admin.uploadLogFile(shared.projectId, logFile({ code: 'someone-else' })),
        422,
        'IMPORT_FILE_INVALID',
        'PROJECT_CODE_MISMATCH',
      );
    });

    it('rejects a Shop Drawing file when the upload says Material', async () => {
      await expectProblem(
        admin.uploadLogFile(shared.projectId, logFile({ logType: 'SD' }), { logType: 'MS' }),
        422,
        'IMPORT_FILE_INVALID',
        'SHEET_NOT_FOUND',
      );
    });
  });

  describe('dry run, holds and decisions', () => {
    it('reports a dry run without applying it', async () => {
      const smaller = logFile({ edit: (rows) => rows.slice(0, 10) });
      const run = await admin.uploadLogFile(shared.projectId, smaller, { dryRun: true });
      expect(run.status).toBe('DRY_RUN');
      expect(run.dryRun).toBe(true);
      expect(run.counts.removed).toBeGreaterThan(0);
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBe(
        target.expected.kpis.total,
      );
    });

    it('holds a file that would remove many rows, applies it only after a confirmation', async () => {
      const run = await engineer.uploadLogFile(
        shared.projectId,
        logFile({ edit: (rows) => rows.slice(0, 14) }),
      );
      expect(run.status).toBe('NEEDS_CONFIRMATION');
      expect(run.holds.map((h) => h.code)).toContain('MANY_ROWS_REMOVED');
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBe(
        target.expected.kpis.total,
      );
      const confirmed = await engineer.confirmSyncRun(shared.projectId, run.id);
      expect(confirmed.status).toMatch(/SUCCEEDED/);
      expect((await engineer.confirmSyncRun(shared.projectId, run.id)).id).toBe(run.id);
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBeLessThan(
        target.expected.kpis.total,
      );
      const restored = await admin.uploadLogFile(shared.projectId, logFile());
      expect(restored.status).toMatch(/SUCCEEDED/);
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBe(
        target.expected.kpis.total,
      );
    });

    it('discards a held run on reject and keeps the data', async () => {
      const run = await admin.uploadLogFile(
        shared.projectId,
        logFile({ edit: (rows) => rows.slice(0, 5) }),
      );
      expect(run.status).toBe('NEEDS_CONFIRMATION');
      const waiting = await admin.listFiles({ projectId: shared.projectId, status: ['WAITING'] });
      expect(waiting.items.map((f) => f.waitingRunId)).toEqual([run.id]);
      const rejected = await admin.rejectSyncRun(shared.projectId, run.id);
      expect(rejected.status).toBe('DISCARDED');
      await expectProblem(admin.confirmSyncRun(shared.projectId, run.id), 409, 'CONFLICT');
      expect((await admin.getKpis(shared.projectId, MS)).tiles.total).toBe(
        target.expected.kpis.total,
      );
    });

    it('lists source files, runs, skipped rows and row warnings', async () => {
      const files = await admin.listSourceFiles(shared.projectId);
      expect(files.items.some((f) => f.logType === 'MS' && f.status === 'ACTIVE')).toBe(true);
      const runs = await admin.listSyncRuns(shared.projectId, { pageSize: 5 });
      expect(runs.items.length).toBeGreaterThan(0);
      const first = runs.items.find((r) => r.status.startsWith('SUCCEEDED'));
      expect(first).toBeDefined();
      expect((await admin.getSyncRun(shared.projectId, first?.id ?? '')).id).toBe(first?.id);
      await expectProblem(admin.getSyncRun(shared.projectId, 'nope'), 404, 'NOT_FOUND');
      expect(
        (await admin.listSkippedRows(shared.projectId, first?.id ?? '')).total,
      ).toBeGreaterThanOrEqual(0);
      const warnings = await admin.listRowWarnings(shared.projectId, { pageSize: 200 });
      expect(warnings.items.every((w) => w.logType === 'MS')).toBe(true);
    });

    it('re-reads the source file on a manual sync and finds nothing new', async () => {
      const run = await engineer.triggerSync(shared.projectId, { logType: 'MS' });
      expect(run.trigger).toBe('MANUAL');
      expect(run.counts.new).toBe(0);
      expect(run.counts.changed).toBe(0);
      expect(run.counts.removed).toBe(0);
    });

    it('creates a second project for the portfolio sums', async () => {
      const run = await admin.uploadLogFile(
        null,
        logFile({ code: OTHER_CODE, edit: (rows) => rows.slice(0, 20) }),
      );
      shared.otherProjectId = run.projectId ?? '';
      const users = (await admin.listUsers()).items.filter((u) => u.role !== 'ADMIN');
      await admin.approveProject(shared.otherProjectId, { userIds: users.map((u) => u.id) });
      expect((await admin.getProject(shared.otherProjectId)).status).toBe('ACTIVE');
    });
  });
}
