import { describe, expect, it } from 'vitest';
import { editRow, expectProblem, logFile, type Clients } from './helpers';

/** What the files changed and what is wrong in them (docs/05 section 18), on a project of its own (`ctr-upd`). */
export function describeUpdates({ admin, viewer }: Clients): void {
  const CODE = 'ctr-upd';

  async function upload(edit?: ReturnType<typeof editRow>): Promise<string> {
    const analysis = await admin.analyseUpload(logFile({ code: CODE, logType: 'SD', edit }));
    if (analysis.outcome !== 'READY') throw new Error(`expected READY, got ${analysis.outcome}`);
    const run = await admin.commitImport(analysis.uploadId, { logType: 'SD', projectCode: CODE, projectName: 'Updates Project' });
    return run.projectId ?? '';
  }

  describe('updates and data checks', () => {
    it('a first file is all new; an answer without its date is listed as a mistake', async () => {
      const projectId = await upload();
      const first = await admin.getUpdates(projectId, { logType: 'SD', period: 'LATEST' });
      const all = await admin.listSubmittals(projectId, { logType: 'SD', revisionState: ['L', 'S', 'X'] });
      expect(first.groups.find((g) => g.id === 'NEW')?.count).toBe(all.total);
      expect(first.lastFile?.name).toMatch(/\.xlsx$/);

      const open = (await admin.listSubmittals(projectId, { logType: 'SD', status: ['UR'] })).items[0];
      if (open === undefined) throw new Error('no row under review');
      await upload(editRow(open.submittalRef, open.rev, { consultantCode: 'B' }));
      const checks = await admin.getDataChecks(projectId, { logType: 'SD' });
      const group = checks.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE');
      expect(group?.items.find((i) => i.id === open.id)?.excelRow).toBeGreaterThan(0);
      expect(checks.rows).toBeGreaterThanOrEqual(group?.count ?? 1);
      // Both files were read this week, so the row is new in it, whatever happened to it since.
      const week = await admin.getUpdates(projectId, { logType: 'SD', period: 'WEEK' });
      expect(week.groups.find((g) => g.id === 'NEW')?.count).toBe(all.total);
      expect(week.groups.some((g) => g.id === 'APPROVED')).toBe(false);
    });

    it('hides a project the caller cannot see', async () => {
      await expectProblem(viewer.getUpdates('no-such-project', { logType: 'SD', period: 'WEEK' }), 404, 'NOT_FOUND');
      await expectProblem(viewer.getDataChecks('no-such-project', { logType: 'SD' }), 404, 'NOT_FOUND');
    });
  });
}
