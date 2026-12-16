import type { SubcontractorMerge, SubcontractorQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients, type Shared } from './helpers';

/**
 * Two names of one subcontractor merged by hand (ADR-0015 A2): admins only, with a reason; every live figure, filter and
 * list follows, the rows keep their Excel value, and undoing gives the old figures back.
 */
export function describeSubcontractorMerges(clients: Clients, shared: Shared): void {
  const { admin, tm, viewer } = clients;
  const reason = 'Same trade licence';
  const scope = (): SubcontractorQuery => ({ logType: 'MS', projectIds: [shared.projectId] });
  const directory = async () => (await viewer.listSubcontractors(scope())).items.filter((e) => e.key !== '(none)');

  describe('merging subcontractor names (ADR-0015 A2)', () => {
    let merge: SubcontractorMerge | undefined;
    let before: Awaited<ReturnType<typeof directory>> = [];
    const firms = () => {
      const [into, from] = before;
      if (into === undefined || from === undefined) throw new Error('expected two subcontractors in the sample');
      return { into, from };
    };

    it('is for admins only and needs two different names and a reason', async () => {
      before = await directory();
      const { into, from } = firms();
      const input = { from: from.name, into: into.name, reason };
      for (const client of [tm, viewer]) {
        await expectProblem(client.mergeSubcontractors(input), 403, 'FORBIDDEN');
        await expectProblem(client.listSubcontractorMerges(), 403, 'FORBIDDEN');
      }
      await expectProblem(admin.mergeSubcontractors({ ...input, reason: ' ' }), 400, 'VALIDATION_FAILED');
      await expectProblem(admin.mergeSubcontractors({ ...input, from: into.name.toUpperCase() }), 400, 'VALIDATION_FAILED');
      expect(await directory()).toEqual(before);
    });

    it('counts both names as one in the directory, the page, the KPIs, the filter values and the register', async () => {
      const { into, from } = firms();
      merge = await admin.mergeSubcontractors({ from: from.name, into: into.name, reason });
      expect(merge).toMatchObject({ from: { key: from.key }, into: { key: into.key, name: into.name }, reason });
      expect((await admin.listSubcontractorMerges()).items[0]).toEqual(merge);

      const total = into.total + from.total;
      const after = await directory();
      expect(after).toHaveLength(before.length - 1);
      expect(after.find((e) => e.key === into.key)).toMatchObject({ name: into.name, total });
      // The old link opens the merged subcontractor.
      const profile = await viewer.getSubcontractor(from.key, scope());
      expect(profile).toMatchObject({ key: into.key, name: into.name, totals: { total } });
      expect(profile.aliases).toContain(from.name);
      const kpis = await viewer.getKpis(shared.projectId, { logType: 'MS' });
      expect(kpis.subcontractors.find((s) => s.key === into.key)?.total).toBe(total);
      const options = await viewer.getFilterOptions(shared.projectId, 'MS');
      expect(options.subcontractors).toContain(into.name);
      expect(options.subcontractors).not.toContain(from.name);
      const rows = await viewer.listSubmittals(shared.projectId, { logType: 'MS', subcontractor: [into.name], pageSize: 200 });
      expect(rows.total).toBe(total);
      // The Excel value of the rows is untouched.
      expect(rows.items.filter((r) => r.subcontractor === from.name).length).toBeGreaterThan(0);
    });

    it('refuses a chain, a cycle and a second target', async () => {
      const { into, from } = firms();
      for (const input of [
        { from: into.name, into: from.name },
        { from: into.name, into: 'Another Firm' },
        { from: 'Another Firm', into: from.name },
        { from: from.name, into: 'Another Firm' },
      ])
        await expectProblem(admin.mergeSubcontractors({ ...input, reason }), 409, 'CONFLICT');
    });

    it('undoes a merge, with a reason: the figures are what they were', async () => {
      const id = merge?.id ?? '';
      await expectProblem(tm.undoSubcontractorMerge(id, reason), 403, 'FORBIDDEN');
      await expectProblem(admin.undoSubcontractorMerge(id, ''), 400, 'VALIDATION_FAILED');
      await admin.undoSubcontractorMerge(id, 'Two firms after all');
      expect(await directory()).toEqual(before);
      expect((await admin.listSubcontractorMerges()).items.map((m) => m.id)).not.toContain(id);
      await expectProblem(admin.undoSubcontractorMerge(id, reason), 404, 'NOT_FOUND');
    });
  });
}
