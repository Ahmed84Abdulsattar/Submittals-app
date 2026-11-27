import { describe, expect, it } from 'vitest';
import type { ApiError } from '../errors';
import { expectProblem, logFile, MS, textFile, type Clients } from './helpers';

const CODE = 'ctr-del';

/** Every refusal carries a sentence the user can act on and the rule id, never a bare status. */
function expectReason(error: ApiError, code: string): void {
  expect(error.problem?.detail?.trim(), `${error.status} ${error.code} has no detail`).toBeTruthy();
  expect(error.reason.code).toBe(code);
  expect(error.problem?.errors?.[0]?.code, 'errors[0] names the rule').toBe(code);
  expect(error.reason.message.trim().length).toBeGreaterThan(0);
}

/** Refused imports always say why (analyse REFUSED and commit problems). */
function describeRefusalReasons(clients: Clients): void {
  const { admin } = clients;

  describe('import refusals carry the real reason', () => {
    it('REFUSED analyses have a human message; the placeholder one names the code', async () => {
      const text = await admin.analyseUpload(textFile());
      if (text.outcome !== 'REFUSED') throw new Error(`expected REFUSED, got ${text.outcome}`);
      expect(text.message.trim()).not.toBe('');
      const placeholder = await admin.analyseUpload(logFile({ code: 'ixxx' }));
      if (placeholder.outcome !== 'REFUSED') throw new Error('expected REFUSED');
      expect(placeholder.message.toLowerCase()).toContain('ixxx');
    });

    it('a refused commit has a detail and the rule id, whatever its status', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: CODE }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const placeholder = await expectProblem(
        admin.commitImport(analysis.uploadId, {
          logType: 'MS',
          projectCode: 'ixxx',
          projectName: 'X',
        }),
        422,
        'PROJECT_CODE_PLACEHOLDER',
      );
      expectReason(placeholder, 'PROJECT_CODE_PLACEHOLDER');
      expect(placeholder.reason.message.toLowerCase()).toContain('ixxx');
      const expired = await expectProblem(
        admin.commitImport('no-such-upload', { logType: 'MS', projectCode: CODE }),
        410,
        'UPLOAD_EXPIRED',
      );
      expectReason(expired, 'UPLOAD_EXPIRED');
      const noName = await expectProblem(
        admin.commitImport(analysis.uploadId, { logType: 'MS', projectCode: CODE }),
        400,
        'VALIDATION_FAILED',
      );
      expectReason(noName, 'PROJECT_NAME_REQUIRED');
      expect(noName.problem?.errors?.[0]?.path).toBe('projectName');
    });
  });
}

/** DELETE /projects/{projectId} (admin, `projects:delete`) and its preview. Company-wide issues and lessons (D46) stay. */
export function describeProjectDelete(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  let projectId = '';

  describeRefusalReasons(clients);

  describe('project delete', () => {
    it('previews what goes for good', async () => {
      const analysis = await admin.analyseUpload(logFile({ code: CODE }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      const run = await admin.commitImport(analysis.uploadId, {
        logType: 'MS',
        projectCode: CODE,
        projectName: 'Project to delete',
      });
      projectId = run.projectId ?? '';
      const row = (await admin.listSubmittals(projectId, MS)).items[0];
      await admin.addComment(projectId, row?.id ?? '', { body: 'Goes with the project.' });
      const preview = await admin.getProjectDeletePreview(projectId);
      expect(preview).toMatchObject({ files: 1, comments: 1, monthSnapshots: 0 });
      expect(preview).not.toHaveProperty('issues');
      expect(preview).not.toHaveProperty('lessons');
      expect(preview.submittals).toBeGreaterThan(0);
    });

    it('is for admins only', async () => {
      for (const client of [tm, engineer, viewer]) {
        await expectProblem(client.getProjectDeletePreview(projectId), 403, 'FORBIDDEN');
        await expectProblem(client.deleteProject(projectId), 403, 'FORBIDDEN');
      }
    });

    it('deletes the project and everything of it; the code can be used again', async () => {
      const issue = await admin.createIssue({ type: 'CONCERN', title: 'Stays', status: 'OPEN' });
      await admin.deleteProject(projectId);
      const issues = await admin.listIssues({ q: 'Stays', pageSize: 100 });
      expect(issues.items.map((i) => i.id)).toContain(issue.id);
      await expectProblem(admin.getProject(projectId), 404, 'NOT_FOUND');
      await expectProblem(admin.getProjectDeletePreview(projectId), 404, 'NOT_FOUND');
      await expectProblem(admin.deleteProject(projectId), 404, 'NOT_FOUND');
      const projects = (await admin.listAdminProjects()).items;
      expect(projects.some((p) => p.code === CODE)).toBe(false);
      const files = await admin.listFiles();
      expect(files.items.some((f) => f.project.id === projectId)).toBe(false);
      const again = await admin.analyseUpload(logFile({ code: CODE }));
      if (again.outcome !== 'READY') throw new Error(`expected READY, got ${again.outcome}`);
      expect(again.project).toMatchObject({ exists: false, projectId: null });
    });
  });
}
