import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

/** Comments, attachments and issues: managed in the app, always allowed, never touched by a sync. Issues are company-wide (D46). */
export function describeCollaboration(
  clients: Clients,
  target: ContractTarget,
  shared: Shared,
): void {
  const { engineer, viewer, admin } = clients;
  let rowId = '';

  describe('comments and attachments', () => {
    it('adds and lists comments with the author from the session', async () => {
      rowId =
        (await viewer.listSubmittals(shared.projectId, { logType: 'MS', pageSize: 1 })).items[0]
          ?.id ?? '';
      const comment = await engineer.addComment(shared.projectId, rowId, {
        body: 'Please check the sample location.',
      });
      expect(comment.author.id).toBeTruthy();
      const page = await viewer.listComments(shared.projectId, rowId);
      expect(page.items.map((c) => c.id)).toContain(comment.id);
      await expectProblem(
        viewer.addComment(shared.projectId, rowId, { body: 'Read only user' }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        engineer.addComment(shared.projectId, rowId, { body: '' }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        engineer.addComment(shared.projectId, 'nope', { body: 'x' }),
        404,
        'NOT_FOUND',
      );
    });

    it('uploads, downloads and deletes an attachment', async () => {
      const file = new File(['%PDF-1.4 test'], 'sample.pdf', { type: 'application/pdf' });
      const attachment = await engineer.uploadAttachment(shared.projectId, rowId, file);
      expect(attachment).toMatchObject({ fileName: 'sample.pdf', contentType: 'application/pdf' });
      expect(
        (await viewer.listAttachments(shared.projectId, rowId)).items.map((a) => a.id),
      ).toContain(attachment.id);
      const blob = await viewer.downloadAttachment(shared.projectId, rowId, attachment.id);
      expect(await blob.text()).toBe('%PDF-1.4 test');
      await expectProblem(
        viewer.deleteAttachment(shared.projectId, rowId, attachment.id),
        403,
        'FORBIDDEN',
      );
      await engineer.deleteAttachment(shared.projectId, rowId, attachment.id);
      await expectProblem(
        viewer.downloadAttachment(shared.projectId, rowId, attachment.id),
        404,
        'NOT_FOUND',
      );
    });

    it('refuses a file type that is not on the allow-list', async () => {
      const exe = new File(['MZ'], 'run.exe', { type: 'application/x-msdownload' });
      await expectProblem(
        engineer.uploadAttachment(shared.projectId, rowId, exe),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('refuses with 415 a disguised file and a macro-enabled Office file (security review M3)', async () => {
      const disguised = new File(['<html><script>alert(1)</script>'], 'plan.pdf', {
        type: 'application/pdf',
      });
      await expectProblem(
        engineer.uploadAttachment(shared.projectId, rowId, disguised),
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'CONTENT_MISMATCH',
      );
      // A zip (PK 03 04) carrying a VBA project: a .xlsm renamed to .xlsx.
      const macro = new File(
        [new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'xl/vbaProject.bin'],
        'book.xlsx',
        { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      );
      await expectProblem(
        engineer.uploadAttachment(shared.projectId, rowId, macro),
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'MACRO_ENABLED',
      );
    });
  });

  describe('issues', () => {
    it('creates, updates and filters Area of Concern and Impact Log items', async () => {
      const issue = await engineer.createIssue({
        type: 'CONCERN',
        title: 'Contract test issue',
      });
      expect(issue.status).toBe('OPEN');
      expect(issue.buildingCodes).toEqual([]);
      // Company-wide (D46): no project in the path, the body or the answer.
      expect(issue).not.toHaveProperty('projectId');
      expect(issue).not.toHaveProperty('project');
      const updated = await engineer.updateIssue(issue.id, {
        status: 'CLOSED',
        risk: 'Low',
      });
      expect(updated).toMatchObject({
        status: 'CLOSED',
        risk: 'Low',
        title: 'Contract test issue',
      });
      const found = await viewer.listIssues({
        type: ['CONCERN'],
        q: 'contract test',
      });
      expect(found.items.map((i) => i.id)).toContain(issue.id);
      await expectProblem(
        viewer.createIssue({ type: 'IMPACT', title: 'x', status: 'OPEN' }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(engineer.updateIssue('nope', { status: 'OPEN' }), 404, 'NOT_FOUND');
      await expectProblem(engineer.updateIssue(issue.id, {}), 400, 'VALIDATION_FAILED');
    });

    it.skipIf(!target.runtimeConfig)(
      'keeps issues available when corrections are switched off',
      async () => {
        await admin.setDemoConfig({ allowLogEdits: false });
        const issue = await engineer.createIssue({
          type: 'IMPACT',
          title: 'While switched off',
        });
        expect(issue.id).toBeTruthy();
        await admin.setDemoConfig({ allowLogEdits: true });
      },
    );
  });
}
