import type { FileSummary } from '@innovo/contracts';
import type { FixtureRow } from '@innovo/importer/fixtures';
import { describe, expect, it } from 'vitest';
import { expectProblem, logFile, type Clients } from './helpers';

/** Import area v2 (D32 to D35): the Files table, its actions, rows to review, the Import hub and the admin projects table. */
export function describeFiles(clients: Clients): void {
  const { admin, tm, engineer } = clients;
  const CODE = 'ctr-f1';
  let projectId = '';
  let first: FileSummary;
  let second: FileSummary;
  let registerTotal = 0;

  /** The first row loses its Material Item: it has a Ref but a missing mandatory value. */
  const withGap = (rows: FixtureRow[]): FixtureRow[] =>
    rows.map((row, i) =>
      i === 0 ? { ...row, fields: { ...row.fields, materialItem: null } } : row,
    );

  async function importFile(file: File): Promise<void> {
    const analysis = await admin.analyseUpload(file);
    if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
    await admin.commitImport(analysis.uploadId, {
      logType: 'MS',
      projectCode: CODE,
      projectName: 'Files Test',
    });
  }

  const filesOf = async () => (await admin.listFiles({ projectId })).items;
  const total = async () =>
    (await admin.listSubmittals(projectId, { logType: 'MS', pageSize: 200 })).total;

  describe('files', () => {
    it('lists every file with who uploaded it, newest first', async () => {
      await importFile(logFile({ code: CODE, dashboard: true }));
      await importFile(logFile({ code: CODE, edit: withGap, dashboard: true }));
      projectId = (await admin.listProjects()).items.find((p) => p.code === CODE)?.id ?? '';
      const items = await filesOf();
      expect(items).toHaveLength(2);
      second = items[0] as FileSummary;
      first = items[1] as FileSummary;
      expect(second).toMatchObject({
        status: 'IN_USE',
        format: 'UNIFIED',
        origin: 'UPLOAD',
        logType: 'MS',
        project: { id: projectId, code: CODE },
      });
      expect(second.uploadedBy?.id).toBeTruthy();
      expect(first.status).toBe('REPLACED');
      expect(first.rowsToReview).toBe(0);
      expect(second.rowsToReview).toBe(1);
      registerTotal = await total();
    });

    it('filters by status and log, and is for admins only', async () => {
      const replaced = await admin.listFiles({ projectId, status: ['REPLACED'] });
      expect(replaced.items.map((f) => f.id)).toEqual([first.id]);
      expect((await admin.listFiles({ projectId, logType: 'SD' })).total).toBe(0);
      for (const client of [tm, engineer]) {
        await expectProblem(client.listFiles(), 403, 'FORBIDDEN');
        await expectProblem(client.getImportAttention(), 403, 'FORBIDDEN');
      }
    });

    it('shows one file with its import history and the actions allowed now', async () => {
      const detail = await admin.getFile(second.id);
      expect(detail.history.length).toBeGreaterThan(0);
      expect(detail.history[0]).toMatchObject({ outcome: 'IMPORTED', trigger: 'UPLOAD' });
      expect(detail.allowed).toEqual({ undo: true, reuse: false, delete: true });
      expect((await admin.getFile(first.id)).allowed).toMatchObject({ undo: false, reuse: true });
      await expectProblem(admin.getFile('no-such-file'), 404, 'NOT_FOUND');
    });

    it('compares each file with its own Excel Dashboard; a row held for review is counted by Excel only', async () => {
      expect((await admin.getFile(first.id)).dashboardCheck?.result).toBe('AGREES');
      const check = (await admin.getFile(second.id)).dashboardCheck;
      expect(check?.result).toBe('DIFFERS');
      const totals = { figure: 'total', excel: 40, app: 39, agrees: false };
      expect(check?.figures.find((f) => f.figure === 'total')).toEqual(totals);
      // Everyone who sees the project sees the check of the file in use.
      const { dashboardCheck } = await admin.getProject(projectId);
      expect(dashboardCheck).toEqual({ SD: null, MS: check, AB: null });
    });

    it('says what undo would do before it does it', async () => {
      const preview = await admin.previewFileAction(second.id, 'UNDO');
      expect(preview).toMatchObject({
        action: 'UNDO',
        allowed: true,
        logBecomesEmpty: false,
        willUse: { id: first.id },
      });
      expect(preview.consequence).toContain('previous file');
      const refused = await admin.previewFileAction(first.id, 'UNDO');
      expect(refused.allowed).toBe(false);
      expect(refused.reason).toBeTruthy();
    });
  });

  describe('rows to review', () => {
    it('holds a row with a Ref but a missing value, counted nowhere until accepted', async () => {
      const page = await admin.listFileReviewRows(second.id);
      expect(page.counts).toEqual({ pending: 1, accepted: 0, rejected: 0 });
      expect(page.items[0]).toMatchObject({ decision: 'PENDING', fileId: second.id });
      expect(page.items[0]?.missing).toContain('Material Item');
      const all = await admin.listReviewRows({ projectId, decision: ['PENDING'] });
      expect(all.total).toBe(1);
      expect((await admin.getImportAttention()).rowsToReview).toBeGreaterThanOrEqual(1);
    });

    it('accepts a row: it joins the register flagged, and rejecting takes it out again', async () => {
      const row = (await admin.listFileReviewRows(second.id)).items[0];
      if (row === undefined) throw new Error('no review row');
      expect(await admin.decideReviewRows({ decision: 'ACCEPTED', ids: [row.id] })).toEqual({
        updated: 1,
      });
      expect(await total()).toBe(registerTotal + 1);
      const flagged = (
        await admin.listSubmittals(projectId, { logType: 'MS', pageSize: 200 })
      ).items.filter((s) => s.acceptedWithMissingData === true);
      expect(flagged).toHaveLength(1);
      const after = await admin.listFileReviewRows(second.id);
      expect(after.counts).toEqual({ pending: 0, accepted: 1, rejected: 0 });
      expect(await admin.decideReviewRows({ decision: 'REJECTED', fileId: second.id })).toEqual({
        updated: 0,
      });
      await admin.decideReviewRows({ decision: 'REJECTED', ids: [row.id] });
      expect(await total()).toBe(registerTotal);
    });

    it('is for admins only and needs ids or a file, not both', async () => {
      await expectProblem(
        engineer.decideReviewRows({ decision: 'ACCEPTED', fileId: second.id }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        admin.decideReviewRows({ decision: 'ACCEPTED', ids: ['x'], fileId: second.id }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        admin.decideReviewRows({ decision: 'ACCEPTED', ids: ['no-such-row'] }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('file actions', () => {
    it('undoes the file in use: the previous file is used again', async () => {
      const result = await admin.runFileAction(second.id, 'UNDO');
      expect(result.file?.status).toBe('UNDONE');
      expect(result.nowInUse?.id).toBe(first.id);
      expect((await admin.getFile(first.id)).status).toBe('IN_USE');
      await expectProblem(admin.runFileAction(second.id, 'UNDO'), 409, 'FILE_ACTION_NOT_ALLOWED');
    });

    it('uses an undone file again; the file in use becomes Replaced', async () => {
      const result = await admin.runFileAction(second.id, 'REUSE');
      expect(result.file?.status).toBe('IN_USE');
      expect((await admin.getFile(first.id)).status).toBe('REPLACED');
      await expectProblem(admin.runFileAction(second.id, 'REUSE'), 409, 'FILE_ACTION_NOT_ALLOWED');
    });

    it('deletes a replaced file and its submittals for good', async () => {
      const preview = await admin.previewFileAction(first.id, 'DELETE');
      expect(preview).toMatchObject({ allowed: true, permanent: true });
      const result = await admin.runFileAction(first.id, 'DELETE');
      expect(result.file).toBeNull();
      expect((await filesOf()).map((f) => f.id)).toEqual([second.id]);
    });

    it('says the log becomes empty when the only file is undone or deleted', async () => {
      const undo = await admin.previewFileAction(second.id, 'UNDO');
      expect(undo).toMatchObject({ allowed: true, logBecomesEmpty: true, willUse: null });
      expect(undo.consequence).toContain(`Project ${CODE} will have no Material submittals`);
      expect(undo).toMatchObject({
        commentsAffected: 0,
        correctionsAffected: 0,
        attachmentsAffected: 0,
      });
      const row = (await admin.listSubmittals(projectId, { logType: 'MS', pageSize: 1 })).items[0];
      if (row === undefined) throw new Error('no submittal');
      await admin.addComment(projectId, row.id, { body: 'Checked on site.' });
      await admin.uploadAttachment(
        projectId,
        row.id,
        new File(['%PDF-1.4 stamp'], 'stamp.pdf', { type: 'application/pdf' }),
      );
      const del = await admin.previewFileAction(second.id, 'DELETE');
      expect(del).toMatchObject({
        logBecomesEmpty: true,
        commentsAffected: 1,
        correctionsAffected: 0,
        attachmentsAffected: 1,
      });
      await admin.runFileAction(second.id, 'DELETE');
      expect(await filesOf()).toHaveLength(0);
      expect(await total()).toBe(0);
    });
  });

  describe('admin projects', () => {
    it('lists every project with files, rows to review and members; admins only', async () => {
      const row = (await admin.listAdminProjects()).items.find((p) => p.id === projectId);
      expect(row).toMatchObject({
        code: CODE,
        status: 'ACTIVE',
        files: { SD: null, MS: null, AB: null },
        submittals: { SD: 0, MS: 0, AB: 0 },
        rowsToReview: 0,
      });
      await expectProblem(engineer.listAdminProjects(), 403, 'FORBIDDEN');
    });

    it('edits name and settings (the name is trimmed) and archives and activates', async () => {
      const updated = await admin.updateProject(projectId, {
        name: '  Files Renamed  ',
        reviewDaysRev0: 10,
        rejectionTarget: 0.2,
        excelAgeWarningDays: 14,
      });
      expect(updated).toMatchObject({ name: 'Files Renamed', reviewDaysRev0: 10 });
      expect(updated.settings.rejectionTarget).toBeCloseTo(0.2);
      expect(updated.settings.excelAgeWarningDays).toBe(14);
      await expectProblem(admin.updateProject(projectId, { excelAgeWarningDays: 0 }), 400, 'VALIDATION_FAILED');
      expect((await admin.updateProject(projectId, { status: 'ARCHIVED' })).status).toBe(
        'ARCHIVED',
      );
      const listed = (await admin.listAdminProjects()).items.find((p) => p.id === projectId);
      expect(listed?.status).toBe('ARCHIVED');
      expect((await admin.listPortfolioProjects()).items.map((p) => p.id)).not.toContain(projectId);
      expect((await admin.updateProject(projectId, { status: 'ACTIVE' })).status).toBe('ACTIVE');
    });

    it('refuses every import into an archived project with 409 PROJECT_ARCHIVED', async () => {
      await importFile(logFile({ code: CODE }));
      await importFile(logFile({ code: CODE, edit: (rows) => rows.slice(1) }));
      const [inUse, replaced] = (await filesOf()) as [FileSummary, FileSummary];
      await admin.updateProject(projectId, { status: 'ARCHIVED' });
      const archived = (call: Promise<unknown>) =>
        expectProblem(call, 409, 'CONFLICT', 'PROJECT_ARCHIVED');
      const analysis = await admin.analyseUpload(logFile({ code: CODE }));
      if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
      // Warned before Import: the analysis carries the same rule and words as the commit's 409.
      expect(analysis).toMatchObject({
        canCommit: false,
        blockedReason: {
          code: 'PROJECT_ARCHIVED',
          message: `Project ${CODE} is archived; activate it before importing.`,
        },
      });
      const filesBefore = (await filesOf()).length;
      const runsOf = async () => (await admin.listSourceFiles(projectId)).items.map((f) => f.lastSyncRunId);
      const runsBefore = await runsOf();
      await archived(admin.commitImport(analysis.uploadId, { logType: 'MS', projectCode: CODE }));
      // Refused up front: no file and no run is stored.
      expect((await filesOf()).length).toBe(filesBefore);
      expect(await runsOf()).toEqual(runsBefore);
      await archived(admin.runFileAction(inUse.id, 'UNDO'));
      await archived(admin.runFileAction(replaced.id, 'REUSE'));
      await archived(admin.runFileAction(inUse.id, 'DELETE'));
      const undo = await admin.previewFileAction(inUse.id, 'UNDO');
      expect(undo.allowed).toBe(false);
      expect(undo.reason).toContain('archived');
      expect((await admin.runFileAction(replaced.id, 'DELETE')).file).toBeNull();
      await admin.updateProject(projectId, { status: 'ACTIVE' });
      expect((await admin.runFileAction(inUse.id, 'DELETE')).file).toBeNull();
    });

    it('refuses an empty change, a bad value and a non-admin', async () => {
      await expectProblem(admin.updateProject(projectId, {}), 400, 'VALIDATION_FAILED');
      await expectProblem(
        admin.updateProject(projectId, { reviewDaysRev0: 0 }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(engineer.updateProject(projectId, { name: 'x' }), 403, 'FORBIDDEN');
    });
  });
}
