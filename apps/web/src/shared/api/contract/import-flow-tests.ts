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

/** One-step import (D30) and its undo on the Files page (D32): analyse, edit, commit, undo. */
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

  describe('undo from the Files page (D32)', () => {
    it('only an admin may undo an import or delete a file', async () => {
      const files = await admin.listSourceFiles(projectId);
      const active = files.items.find((f) => f.status === 'ACTIVE');
      expect(active).toBeDefined();
      await expectProblem(engineer.runFileAction(active?.id ?? '', 'UNDO'), 403, 'FORBIDDEN');
      await expectProblem(engineer.runFileAction(active?.id ?? '', 'DELETE'), 403, 'FORBIDDEN');
    });

    it('undoes the import: the log is empty and a second undo is 409 FILE_ACTION_NOT_ALLOWED', async () => {
      const file = (await admin.listSourceFiles(projectId)).items.find((f) => f.lastSyncRunId === runId);
      const result = await admin.runFileAction(file?.id ?? '', 'UNDO');
      expect(result).toMatchObject({ action: 'UNDO', file: { status: 'UNDONE' }, nowInUse: null });
      expect((await admin.getKpis(projectId, MS)).tiles.total).toBe(0);
      await expectProblem(admin.runFileAction(file?.id ?? '', 'UNDO'), 409, 'FILE_ACTION_NOT_ALLOWED');
      await expectProblem(admin.runFileAction('nope', 'UNDO'), 404, 'NOT_FOUND');
    });
  });
}
