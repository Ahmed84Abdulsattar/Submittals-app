import type { Submittal } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, magic, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

const CANONICAL_DISCIPLINES = ['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT'];

/** The register: default latest rows, filters (date rule D5, location SD only), sort, detail, history, export. */
export function describeRegister(clients: Clients, target: ContractTarget, shared: Shared): void {
  const { viewer, engineer } = clients;
  const expected = target.expected;
  const all = async (
    query: Parameters<typeof viewer.listSubmittals>[1] = { logType: 'MS' },
  ): Promise<Submittal[]> =>
    (await viewer.listSubmittals(shared.projectId, { ...query, pageSize: 200 })).items;

  describe('register list', () => {
    it('shows the latest rows by default, in the page envelope', async () => {
      const page = await viewer.listSubmittals(shared.projectId, { logType: 'MS', pageSize: 10 });
      expect(page).toMatchObject({
        page: 1,
        pageSize: 10,
        total: expected.kpis.total,
        totalPages: 4,
      });
      expect(page.items).toHaveLength(10);
      expect(page.items.every((s) => s.revisionState === 'L' && s.logType === 'MS')).toBe(true);
    });

    it('returns every revision on request, with the state on each row', async () => {
      const rows = await all({ logType: 'MS', revisionState: ['L', 'S', 'X'] });
      expect(rows).toHaveLength(expected.rows);
      expect(rows.filter((s) => s.revisionState === 'S')).toHaveLength(expected.revisionStates.S);
    });

    it('rows carry the computed fields and the Excel overdue value', async () => {
      const rows = await all();
      const submitted = rows.find((s) => s.dateSubmitted !== null);
      expect(submitted?.reviewPeriodDays).toBe(14);
      expect(submitted?.dueDate).not.toBeNull();
      expect(submitted?.overdueSource).toBe('EXCEL');
      expect(rows.filter((s) => s.overdueDays !== null && s.overdueDays > 0)).toHaveLength(
        expected.kpis.overdue,
      );
      const group = rows.find((s) => s.logType === 'MS' && s.group !== null);
      expect(group).toBeDefined();
    });

    it('filters by status, discipline, subcontractor and search text', async () => {
      const rows = await all();
      const b = await all({ logType: 'MS', status: ['B'] });
      expect(b).toHaveLength(rows.filter((s) => s.status === 'B').length);
      const discipline = rows[0]?.discipline ?? '';
      expect(
        (await all({ logType: 'MS', discipline: [discipline] })).every(
          (s) => s.discipline === discipline,
        ),
      ).toBe(true);
      const subcontractor = rows.find((s) => s.subcontractor !== null)?.subcontractor ?? '';
      const bySub = await all({ logType: 'MS', subcontractor: [subcontractor.toUpperCase()] });
      expect(bySub.length).toBe(
        rows.filter((s) => s.subcontractor?.toLowerCase() === subcontractor.toLowerCase()).length,
      );
      const ref = rows[3]?.submittalRef ?? '';
      expect(
        (await all({ logType: 'MS', q: ref.toLowerCase() })).some((s) => s.submittalRef === ref),
      ).toBe(true);
    });

    it('applies the date range to Date Submitted, and to Planned Submission Date for rows not submitted', async () => {
      const rows = await all();
      const inRange = (s: Submittal) => {
        const date = s.dateSubmitted ?? s.plannedSubmissionDate;
        return date !== null && date >= '2026-09-01' && date <= '2026-09-30';
      };
      const got = await all({ logType: 'MS', from: '2026-09-01', to: '2026-09-30' });
      expect(got.map((s) => s.id).sort()).toEqual(
        rows
          .filter(inRange)
          .map((s) => s.id)
          .sort(),
      );
      expect(got.length).toBeGreaterThan(0);
      expect((await all({ logType: 'MS', from: '2099-01-01' })).length).toBe(0);
    });

    it('filters overdue rows', async () => {
      expect(await all({ logType: 'MS', overdue: true })).toHaveLength(expected.kpis.overdue);
    });

    it('splits the overdue rows by age: every age opens as many rows as it counts', async () => {
      const ages = (await viewer.getKpis(shared.projectId, { logType: 'MS' })).overdueAges ?? [];
      expect(ages).toHaveLength(4);
      expect(ages.reduce((sum, age) => sum + age.count, 0)).toBe(expected.kpis.overdue);
      for (const { from, to, count } of ages) {
        const rows = await all({ logType: 'MS', overdueMin: from, ...(to === null ? {} : { overdueMax: to }) });
        expect(rows).toHaveLength(count);
      }
    });

    it('sorts, with empty values last', async () => {
      const desc = await all({
        logType: 'MS',
        sort: { field: 'dateSubmitted', direction: 'desc' },
      });
      const dates = desc.map((s) => s.dateSubmitted).filter((d): d is string => d !== null);
      expect(dates).toEqual([...dates].sort().reverse());
      expect(desc.at(-1)?.dateSubmitted).toBeNull();
    });

    it('refuses Shop Drawing-only filters for Material, unknown parameters and bad values', async () => {
      await expectProblem(
        viewer.listSubmittals(shared.projectId, { logType: 'MS', location2: ['Tower A'] }),
        400,
        'VALIDATION_FAILED',
      );
      expect((await all({ logType: 'SD', location2: ['Tower A'] })).length).toBe(0);
      expect((await all({ logType: 'AB', location2: ['Tower A'] })).length).toBe(0);
      const response = await fetch(
        `${target.baseUrl}/projects/${shared.projectId}/submittals?colour=red`,
        {
          headers: target.roles.viewer,
        },
      );
      expect(response.status).toBe(400);
      expect((await response.json()).code).toBe('VALIDATION_FAILED');
      await expectProblem(
        viewer.listSubmittals(shared.projectId, {
          logType: 'MS',
          from: '2026-12-31',
          to: '2026-01-01',
        }),
        400,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('row detail, history and export', () => {
    it('reads one row and its revision history, oldest first, including superseded rows', async () => {
      const rows = await all({ logType: 'MS', revisionState: ['L', 'S', 'X'] });
      const superseded = rows.find((s) => s.revisionState === 'S');
      expect(superseded).toBeDefined();
      const detail = await viewer.getSubmittal(shared.projectId, superseded?.id ?? '');
      expect(detail.submittalRef).toBe(superseded?.submittalRef);
      const history = await viewer.listRevisions(shared.projectId, detail.id);
      expect(history.items.length).toBeGreaterThan(1);
      expect(history.items.map((s) => s.rev)).toEqual(
        [...history.items.map((s) => s.rev)].sort((a, b) => a - b),
      );
      expect(history.items.at(-1)?.revisionState).toBe('L');
      const { stages, changes } = await viewer.getSubmittalHistory(shared.projectId, detail.id);
      expect(stages.length).toBeGreaterThan(0);
      expect(stages.slice(0, -1).every((s) => s.to !== null)).toBe(true);
      expect(changes).toEqual([]);
      const count = history.items.length;
      expect(detail.revisionCount).toBe(count);
      expect(history.items.every((s) => s.revisionCount === count)).toBe(true);
      const listed = rows.filter((s) => s.submittalRef === detail.submittalRef);
      expect(listed.every((s) => s.revisionCount === count)).toBe(true);
      await expectProblem(viewer.getSubmittal(shared.projectId, 'nope'), 404, 'NOT_FOUND');
      await expectProblem(viewer.getSubmittalHistory(shared.projectId, 'nope'), 404, 'NOT_FOUND');
    });

    it('has no routes to create a row or a revision, or to patch a row', async () => {
      const rows = await all();
      const id = rows[0]?.id ?? '';
      const base = `${target.baseUrl}/projects/${shared.projectId}/submittals`;
      const headers = { ...target.roles.admin, 'content-type': 'application/json' };
      for (const [method, url] of [
        ['POST', base],
        ['PATCH', `${base}/${id}`],
        ['POST', `${base}/${id}/revisions`],
      ] as const) {
        const response = await fetch(url, { method, headers, body: '{}' });
        expect(response.status, `${method} ${url}`).toBe(404);
      }
    });

    it('exports the register with the same filters as an .xlsx file', async () => {
      const blob = await engineer.exportSubmittals(shared.projectId, {
        logType: 'MS',
        status: ['B'],
      });
      expect(await magic(blob)).toMatch(/^PK/);
      expect(blob.size).toBeGreaterThan(500);
    });

    it('exports whole months of one project (ADR-0031): both months or none, in order, never days', async () => {
      const blob = await engineer.exportSubmittals(shared.projectId, { logType: 'MS', fromMonth: '2025-01', toMonth: '2026-12' });
      expect(await magic(blob)).toMatch(/^PK/);
      await expectProblem(
        engineer.exportSubmittals(shared.projectId, { logType: 'MS', fromMonth: '2026-03', toMonth: '2026-01' }),
        400,
        'VALIDATION_FAILED',
      );
      await expectProblem(engineer.exportSubmittals(shared.projectId, { logType: 'MS', fromMonth: '2026-03' }), 400, 'VALIDATION_FAILED');
    });

    it('serves reference lists and filter options', async () => {
      const lists = await viewer.getReferenceLists(shared.projectId);
      expect(lists.statusCodes.map((s) => s.code)).toEqual([
        'A',
        'B',
        'C',
        'D',
        'E',
        'TR',
        'UR',
        'NS',
      ]);
      // D48 / ADR-0017: the 9 canonical disciplines with their variants, OT the one fallback.
      expect(lists.disciplines.map((d) => d.code)).toEqual(CANONICAL_DISCIPLINES);
      expect(lists.disciplines.filter((d) => d.fallback).map((d) => d.code)).toEqual(['OT']);
      expect(lists.disciplines.find((d) => d.code === 'STU')?.variants).toEqual(
        expect.arrayContaining(['STR', 'ST']),
      );
      const options = await viewer.getFilterOptions(shared.projectId, 'MS');
      expect(options.subcontractors.length).toBeGreaterThan(0);
      expect(options.location1).toEqual([]);
      for (const code of options.disciplines) expect(CANONICAL_DISCIPLINES).toContain(code);
    });
  });
}
