import { describe, expect, it } from 'vitest';
import { ApiError } from '../errors';
import { eventually, expectProblem, magic, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

const MONTH = '2026-09';
const OLDER = '2026-08';
const NOTES = { technicalIssues: 'Brackets late.', actionsTaken: 'Second supplier.', impactNotes: '' };

/** Frozen month-end reports (ADR-0010): admin-only close and re-close, read-only, every version kept. */
export function describeSnapshots(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { admin, tm, engineer, viewer } = clients;
  const currentMonth = target.reportDate.slice(0, 7);
  const url = (path: string) => `${target.baseUrl}/projects/${shared.projectId}${path}`;

  describe('month states', () => {
    it('labels the current month LIVE and ended months NOT_CLOSED until an admin closes them', async () => {
      const months = (await viewer.listMonths(shared.projectId, 'MS')).items;
      expect(months.find((m) => m.month === currentMonth)).toEqual({
        month: currentMonth,
        state: 'LIVE',
        latestVersion: null,
      });
      expect(months.find((m) => m.month === MONTH)).toEqual({
        month: MONTH,
        state: 'NOT_CLOSED',
        latestVersion: null,
      });
      expect(months.map((m) => m.month)).toEqual([...months.map((m) => m.month)].sort());
    });

    it('lists the ended months awaiting close to admins only (D62)', async () => {
      const awaiting = (await admin.listMonthsAwaitingClose()).items;
      const ours = awaiting.find((m) => m.project.id === shared.projectId && m.month === MONTH);
      expect(ours?.logTypes).toContain('MS');
      expect(awaiting.some((m) => m.month === currentMonth)).toBe(false);
      await expectProblem(viewer.listMonthsAwaitingClose(), 403, 'FORBIDDEN');
    });

    it('reads a month that is not closed as 404', async () => {
      await expectProblem(
        viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('the written report before closing (ADR-0010 A4)', () => {
    it('is a draft for admins, with the figures closing would freeze; everyone else reads 404 and cannot write', async () => {
      const draft = await admin.getMonthReport(shared.projectId, MONTH);
      expect(draft).toMatchObject({ state: 'DRAFT', month: MONTH, versions: [] });
      expect(draft.logs.find((l) => l.logType === 'MS')?.tiles?.total).toBeGreaterThan(0);
      await expectProblem(viewer.getMonthReport(shared.projectId, MONTH), 404, 'NOT_FOUND');
      await expectProblem(engineer.saveMonthReport(shared.projectId, MONTH, { text: NOTES }), 403, 'FORBIDDEN');
    });

    it('keeps the notes an admin saves', async () => {
      const saved = await admin.saveMonthReport(shared.projectId, MONTH, { text: NOTES });
      expect(saved).toMatchObject({ state: 'DRAFT', text: NOTES });
      expect(saved.checklist.find((c) => c.id === 'REPORT_WRITTEN')?.ok).toBe(true);
    });
  });

  describe('closing', () => {
    it('refuses everyone but an admin', async () => {
      await expectProblem(tm.closeMonth(shared.projectId, MONTH), 403, 'FORBIDDEN');
      await expectProblem(engineer.closeMonth(shared.projectId, MONTH), 403, 'FORBIDDEN');
      await expectProblem(viewer.closeMonth(shared.projectId, MONTH), 403, 'FORBIDDEN');
      await expectProblem(tm.closePortfolioMonth(MONTH), 403, 'FORBIDDEN');
    });

    it('refuses a month that has not ended with 409', async () => {
      await expectProblem(admin.closeMonth(shared.projectId, currentMonth), 409, 'CONFLICT');
    });

    it('closes an ended month for the project: one frozen version per log type, read-only afterwards', async () => {
      const versions = (await admin.closeMonth(shared.projectId, MONTH, { logType: 'MS' })).items;
      expect(versions).toHaveLength(1);
      expect(versions[0]).toMatchObject({
        logType: 'MS',
        month: MONTH,
        version: 1,
        trigger: 'CLOSE',
        reason: null,
      });
      const snapshot = await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' });
      expect(snapshot.reportDate).toBe('2026-09-30');
      expect(snapshot.kpis.reportDate).toBe('2026-09-30');
      expect(snapshot.kpis.tiles.total).toBeGreaterThan(0);
      expect(snapshot.monthlyProgress.reportMonth).toBe(MONTH);
      expect(snapshot.rejectionTarget).toBe(0.1);
      const rows = await viewer.listSnapshotRows(shared.projectId, MONTH, {
        logType: 'MS',
        pageSize: 200,
      });
      expect(rows.total).toBe(snapshot.kpis.tiles.total);
      expect(rows.items.every((r) => r.revisionState === 'L')).toBe(true);
      const months = (await viewer.listMonths(shared.projectId, 'MS')).items;
      expect(months.find((m) => m.month === MONTH)).toEqual({
        month: MONTH,
        state: 'CLOSED',
        latestVersion: 1,
      });
      await expectProblem(admin.closeMonth(shared.projectId, MONTH), 409, 'CONFLICT');
    });

    it('does not move when the live data changes afterwards', async () => {
      const before = await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' });
      const row = (
        await viewer.listSubmittals(shared.projectId, {
          logType: 'MS',
          status: ['UR'],
          pageSize: 5,
        })
      ).items[0];
      await tm.createCorrection(shared.projectId, row?.id ?? '', {
        field: 'consultantCode',
        value: 'A',
        reason: 'Late reply from the consultant.',
      });
      const after = await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' });
      expect(after).toEqual(before);
      const [correction] = (await tm.listRowCorrections(shared.projectId, row?.id ?? '')).items;
      await tm.withdrawCorrection(shared.projectId, correction?.id ?? '', {
        reason: 'Test data, taking it back.',
      });
    });

    it('freezes the written report with the figures; new text needs a reason and becomes a new version', async () => {
      const report = await viewer.getMonthReport(shared.projectId, MONTH);
      expect(report).toMatchObject({ state: 'FROZEN', text: NOTES, autoFreezeOn: null });
      expect(report.versions.map((v) => [v.version, v.trigger])).toEqual([[1, 'CLOSE']]);
      const text = { ...NOTES, impactNotes: 'Five days.' };
      await expectProblem(admin.saveMonthReport(shared.projectId, MONTH, { text }), 400, 'VALIDATION_FAILED');
      const reason = 'The impact note was missing.';
      const changed = await admin.saveMonthReport(shared.projectId, MONTH, { text, reason });
      expect(changed.text).toEqual(text);
      expect(changed.versions.map((v) => v.version)).toEqual([2, 1]);
      expect((await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' })).version).toBe(1);
    });

    it('has no update or delete routes for closed months (405)', async () => {
      const headers = { ...target.roles.admin, 'content-type': 'application/json' };
      for (const method of ['PUT', 'PATCH', 'DELETE']) {
        const response = await fetch(url(`/snapshots/${MONTH}`), {
          method,
          headers,
          body: method === 'DELETE' ? undefined : '{}',
        });
        expect(response.status, method).toBe(405);
      }
    });
  });

  describe('re-closing', () => {
    it('needs a reason and the admin permission', async () => {
      await expectProblem(
        admin.recloseMonth(shared.projectId, MONTH, { reason: '' }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        admin.recloseMonth(shared.projectId, MONTH, { reason: 'short' }),
        400,
        'VALIDATION_FAILED',
      );
      const input = { reason: 'The consultant returned late replies.' };
      await expectProblem(tm.recloseMonth(shared.projectId, MONTH, input), 403, 'FORBIDDEN');
      await expectProblem(engineer.recloseMonth(shared.projectId, MONTH, input), 403, 'FORBIDDEN');
    });

    it('creates version 2 and keeps version 1 in the audit trail', async () => {
      const reason = 'The consultant returned late replies.';
      const [next] = (await admin.recloseMonth(shared.projectId, MONTH, { reason })).items;
      expect(next).toMatchObject({ version: 2, trigger: 'RECLOSE', reason });
      const versions = (await viewer.listSnapshotVersions(shared.projectId, MONTH, 'MS')).items;
      expect(versions.map((v) => v.version)).toEqual([1, 2]);
      expect((await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS' })).version).toBe(
        2,
      );
      expect(
        (await viewer.getSnapshot(shared.projectId, MONTH, { logType: 'MS', version: 1 })).trigger,
      ).toBe('CLOSE');
      await expectProblem(
        admin.recloseMonth(shared.projectId, OLDER, { reason }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('portfolio close, sums and exports', () => {
    it('closes a month for every active project and sums the project snapshots', async () => {
      const queued = await admin.closePortfolioMonth(OLDER);
      expect(queued.month).toBe(OLDER);
      expect(queued.queued.map((q) => q.projectId)).toContain(shared.projectId);
      // M4: one background job per project (the live stack runs the worker); wait until its snapshot exists.
      await eventually(() => viewer.getSnapshot(shared.projectId, OLDER, { logType: 'MS' }), 30_000);
      const sum = await viewer.getPortfolioSnapshot(OLDER, 'MS');
      const parts = await Promise.all(
        sum.projectIds.map((id) =>
          viewer.getSnapshot(id, OLDER, { logType: 'MS' }).catch(() => null),
        ),
      );
      const total = parts.reduce((n, p) => n + (p?.kpis.tiles.total ?? 0), 0);
      expect(sum.kpis.tiles.total).toBeGreaterThanOrEqual(total);
      expect(sum.projectIds).toContain(shared.projectId);
      expect(sum.logType).toBe('MS');
    });

    it('sums one log type only (D40): a Material-only project is not in the Shop Drawing sum', async () => {
      // On an API without other projects nobody closed Shop Drawings for the month: 404 instead of a sum.
      const sd = await viewer
        .getPortfolioSnapshot(OLDER, 'SD')
        .catch((e: unknown) => (e instanceof ApiError ? e : Promise.reject(e)));
      if (sd instanceof ApiError) {
        expect(sd.status).toBe(404);
        return;
      }
      expect(sd.logType).toBe('SD');
      expect(sd.kpis.scope.filters).toMatchObject({ logType: 'SD' });
      expect(sd.projectIds).not.toContain(shared.projectId);
      expect(sd.missingProjectIds).toContain(shared.projectId);
    });

    it('answers 404 when no project closed that log type for the month', async () => {
      await expectProblem(viewer.getPortfolioSnapshot('2024-01', 'AB'), 404, 'NOT_FOUND');
      await expectProblem(viewer.getPortfolioSnapshot('2024-01', 'MS'), 404, 'NOT_FOUND');
    });

    it('exports a closed month as Excel and PDF', async () => {
      const xlsx = await viewer.exportSnapshot(shared.projectId, MONTH, 'xlsx', 'MS');
      expect(await magic(xlsx)).toMatch(/^PK/);
      const pdf = await viewer.exportSnapshot(shared.projectId, MONTH, 'pdf', 'MS');
      expect(await magic(pdf)).toBe('%PDF');
      expect(await magic(await viewer.exportMonthReport(shared.projectId, MONTH))).toBe('%PDF');
      await expectProblem(viewer.exportMonthReport(shared.projectId, '2024-01'), 404, 'NOT_FOUND');
    });
  });
}
