import { describe, expect, it } from 'vitest';
import {
  expectProblem,
  logFile,
  MS,
  PROJECT_CODE,
  textFile,
  type Clients,
  type Shared,
} from './helpers';

/** One-step import (D30) and the admin controls of D31: analyse, edit, commit, undo, delete. */
export function describeImportFlow(clients: Clients, shared: Shared): void {
  const { admin, engineer, viewer } = clients;
  const NEW_CODE = 'ctr3';
  let uploadId = '';
  let runId = '';
  let projectId = '';

  describe('one-step import', () => {
    it('analyses a unified log of an unknown project without importing it', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: NEW_CODE }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      expect(analysis.format).toBe('UNIFIED');
      expect(analysis.logType).toBe('MS');
      expect(analysis.project).toMatchObject({ code: NEW_CODE, exists: false, projectId: null });
      expect(analysis.counts.rows).toBeGreaterThan(0);
      expect(analysis.canCommit).toBe(true);
      expect(analysis.skippedRows.length).toBeLessThanOrEqual(100);
      const used = analysis.sheets.filter((s) => s.used);
      expect(used.map((s) => s.name)).toEqual(['MS Log']);
      expect(used[0]?.rows).toBeGreaterThan(analysis.counts.rows);
      uploadId = analysis.uploadId;
      const projects = (await admin.listProjects()).items;
      expect(projects.some((p) => p.code === NEW_CODE)).toBe(false);
    });

    it('recognises an existing project by its Project Code', async () => {
      const analysis = await admin.analyseUpload(logFile());
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      expect(analysis.project).toMatchObject({
        code: PROJECT_CODE,
        exists: true,
        projectId: shared.projectId,
      });
    });

    it('refuses a file that is not a workbook and one with the placeholder code, storing nothing', async () => {
      const text = await admin.analyseUpload(textFile());
      expect(text).toMatchObject({ outcome: 'REFUSED', code: 'NOT_XLSX' });
      const placeholder = await admin.analyseUpload(logFile({ code: 'ixxx' }));
      expect(placeholder).toMatchObject({
        outcome: 'REFUSED',
        code: 'PROJECT_CODE_PLACEHOLDER',
      });
    });

    it('lets an engineer analyse but not add a project; a viewer cannot analyse at all', async () => {
      const analysis = await engineer.analyseUpload(logFile({ code: NEW_CODE }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      expect(analysis.canCommit).toBe(false);
      await expectProblem(
        engineer.commitImport(analysis.uploadId, {
          logType: 'MS',
          projectCode: NEW_CODE,
          projectName: 'Not allowed',
        }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(viewer.analyseUpload(logFile()), 403, 'FORBIDDEN');
    });

    it('refuses to commit with a placeholder code, an unknown upload, or no name for a new project', async () => {
      await expectProblem(
        admin.commitImport(uploadId, { logType: 'MS', projectCode: 'XXX', projectName: 'X' }),
        422,
        'PROJECT_CODE_PLACEHOLDER',
      );
      await expectProblem(
        admin.commitImport('no-such-upload', { logType: 'MS', projectCode: NEW_CODE }),
        410,
        'UPLOAD_EXPIRED',
      );
      await expectProblem(
        admin.commitImport(uploadId, { logType: 'MS', projectCode: NEW_CODE }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('commits the analysed upload, creating the project ACTIVE with the typed name', async () => {
      const run = await admin.commitImport(uploadId, {
        logType: 'MS',
        projectCode: NEW_CODE,
        projectName: 'Import Flow Project',
      });
      expect(run.status).toMatch(/SUCCEEDED/);
      expect(run.createdProject).toBe(true);
      runId = run.id;
      projectId = run.projectId ?? '';
      const project = await admin.getProject(projectId);
      expect(project).toMatchObject({ code: NEW_CODE, status: 'ACTIVE' });
      expect((await admin.getKpis(projectId, MS)).tiles.total).toBeGreaterThan(0);
    });
  });

  describe('admin controls (D31)', () => {
    it('only an admin may undo an import or delete a file', async () => {
      await expectProblem(engineer.undoImport(projectId, runId), 403, 'FORBIDDEN');
      const files = await admin.listSourceFiles(projectId);
      const active = files.items.find((f) => f.status === 'ACTIVE');
      expect(active).toBeDefined();
      await expectProblem(engineer.deleteSourceFile(projectId, active?.id ?? ''), 403, 'FORBIDDEN');
    });

    it('refuses to delete the active file: 409 FILE_NOT_DELETABLE', async () => {
      const active = (await admin.listSourceFiles(projectId)).items.find(
        (f) => f.status === 'ACTIVE',
      );
      await expectProblem(
        admin.deleteSourceFile(projectId, active?.id ?? ''),
        409,
        'FILE_NOT_DELETABLE',
      );
    });

    it('undoes the import: the run is DISCARDED and a second undo is 409 IMPORT_UNDO_NOT_POSSIBLE', async () => {
      const result = await admin.undoImport(projectId, runId);
      expect(result.run).toMatchObject({ id: runId, status: 'DISCARDED' });
      expect(result.restoredFileId).toBeNull();
      expect((await admin.getKpis(projectId, MS)).tiles.total).toBe(0);
      await expectProblem(admin.undoImport(projectId, runId), 409, 'IMPORT_UNDO_NOT_POSSIBLE');
      await expectProblem(admin.undoImport(projectId, 'nope'), 404, 'NOT_FOUND');
    });
  });
}
