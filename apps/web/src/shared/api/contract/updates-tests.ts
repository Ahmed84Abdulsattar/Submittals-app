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

      // What can be paged to is what is counted, each row once.
      const seen: string[] = [];
      for (let page = 1; page <= Math.ceil(all.total / 10); page++) {
        const { groups } = await admin.getUpdates(projectId, { logType: 'SD', period: 'LATEST', group: 'NEW', page, pageSize: 10 });
        const news = groups.find((g) => g.id === 'NEW');
        expect([news?.count, news?.found]).toEqual([all.total, all.total]);
        seen.push(...(news?.items.map((i) => i.id) ?? []));
      }
      expect(new Set(seen)).toEqual(new Set(all.items.map((s) => s.id)));
      expect(seen).toHaveLength(all.total);

      const open = (await admin.listSubmittals(projectId, { logType: 'SD', status: ['UR'] })).items[0];
      if (open === undefined) throw new Error('no row under review');
      await upload(editRow(open.submittalRef, open.rev, { consultantCode: 'B' }));
      const checks = await admin.getDataChecks(projectId, { logType: 'SD' });
      const group = checks.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE');
      expect(group?.items.find((i) => i.id === open.id)?.excelRow).toBeGreaterThan(0);
      const searched = await admin.getDataChecks(projectId, { logType: 'SD', group: 'CODE_WITHOUT_RETURN_DATE', q: open.submittalRef.toLowerCase() });
      const match = searched.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE');
      expect(match?.count).toBe(group?.count);
      expect(match?.items.map((i) => i.submittalRef)).toContain(open.submittalRef);
      const none = await admin.getDataChecks(projectId, { logType: 'SD', group: 'CODE_WITHOUT_RETURN_DATE', q: 'no such row' });
      expect(none.groups.find((g) => g.id === 'CODE_WITHOUT_RETURN_DATE')).toEqual({ id: 'CODE_WITHOUT_RETURN_DATE', count: group?.count, found: 0, items: [] });
      expect(checks.rows).toBeGreaterThanOrEqual(group?.count ?? 1);
      // Both files were read this week, so the row is new in it, whatever happened to it since.
      const week = await admin.getUpdates(projectId, { logType: 'SD', period: 'WEEK' });
      expect(week.groups.find((g) => g.id === 'NEW')?.count).toBe(all.total);
      expect(week.groups.some((g) => g.id === 'APPROVED')).toBe(false);
    });

    it('counts for every project what its own page lists', async () => {
      const week = await admin.getPortfolioUpdates({ logType: 'SD', period: 'WEEK' });
      expect(week.projects.map((p) => p.code)).toEqual([...week.projects.map((p) => p.code)].sort((a, b) => a.localeCompare(b)));
      expect(week.projects.map((p) => p.code)).toContain(CODE);
      for (const line of week.projects) {
        const own = await admin.getUpdates(line.projectId, { logType: 'SD', period: 'WEEK' });
        expect(own.groups.map((g) => [g.id, g.count]), line.code).toEqual(Object.entries(line.groups).filter(([, n]) => n > 0));
        expect(line.listed).toBe(own.groups.reduce((sum, g) => sum + g.count, 0));
      }
      expect(week.total.listed).toBe(week.projects.reduce((sum, p) => sum + p.listed, 0));
    });

    it('hides a project the caller cannot see', async () => {
      await expectProblem(viewer.getUpdates('no-such-project', { logType: 'SD', period: 'WEEK' }), 404, 'NOT_FOUND');
      await expectProblem(viewer.getDataChecks('no-such-project', { logType: 'SD' }), 404, 'NOT_FOUND');
    });
  });
}
