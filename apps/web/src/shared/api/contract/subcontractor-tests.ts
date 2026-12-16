import type { SubcontractorDirectoryEntry, SubcontractorQuery } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients, type Shared } from './helpers';
import type { ContractTarget } from './target';

/**
 * Subcontractor drill-down (D42, ADR-0015 C) over the two contract projects (both read the Material sample, so the same
 * subcontractors appear in both): directory, one subcontractor's page, their records and their KPIs on one project.
 */
export function describeSubcontractors(
  clients: Clients,
  target: ContractTarget,
  shared: Shared,
): void {
  const { viewer } = clients;
  const both = (): SubcontractorQuery => ({
    logType: 'MS',
    projectIds: [shared.projectId, shared.otherProjectId],
  });
  /** A named subcontractor present in both projects. */
  const inBoth = async (): Promise<SubcontractorDirectoryEntry> => {
    const found = (await viewer.listSubcontractors(both())).items.find(
      (e) => e.projectCount === 2 && e.key !== '(none)',
    );
    if (found === undefined) throw new Error('expected a subcontractor in both projects');
    return found;
  };

  describe('subcontractor drill-down (D42)', () => {
    it('lists the subcontractors across projects with the counts of the portfolio KPIs', async () => {
      const [directory, kpis] = await Promise.all([
        viewer.listSubcontractors(both()),
        viewer.getPortfolioKpis(both()),
      ]);
      expect(directory.items.reduce((sum, e) => sum + e.total, 0)).toBe(kpis.tiles.total);
      expect(directory.items.map((e) => e.key)).toEqual(kpis.subcontractors.map((s) => s.key));
      for (const entry of directory.items) {
        expect(entry.aliases[0]).toBe(entry.name);
        expect(entry.projectCount).toBeGreaterThanOrEqual(1);
      }
      expect(directory.items.some((e) => e.projectCount === 2)).toBe(true);
    });

    it('opens one subcontractor: totals, each project side by side and the monthly history', async () => {
      const entry = await inBoth();
      const profile = await viewer.getSubcontractor(entry.key, both());
      expect(profile).toMatchObject({ key: entry.key, name: entry.name, logType: 'MS' });
      expect(profile.totals.total).toBe(entry.total);
      expect(profile.tiles.total).toBe(entry.total);
      expect(profile.projects.map((p) => p.projectId).sort()).toEqual(
        [shared.projectId, shared.otherProjectId].sort(),
      );
      expect(profile.projects.reduce((sum, p) => sum + p.kpis.total, 0)).toBe(entry.total);
      const totals = profile.projects.map((p) => p.kpis.total);
      expect(totals).toEqual([...totals].sort((a, b) => b - a));
      expect(profile.projects.every((p) => p.code !== '' && p.name !== '')).toBe(true);
      expect(profile.monthlyProgress.months).toHaveLength(12);
      expect(profile.progressByProject.map((p) => p.projectId)).toEqual(
        profile.projects.map((p) => p.projectId),
      );
    });

    it('says how they perform next to the whole log, with the sample their place is based on', async () => {
      const entry = await inBoth();
      const { performance, tiles } = await viewer.getSubcontractor(entry.key, both());
      const kpis = await viewer.getPortfolioKpis(both());
      expect(performance.rejection.rate).toBe(tiles.reviseOrRejected.rate);
      expect(performance.wholeLog.approvalRate).toBe(kpis.approvalRate);
      const { rank, ranked, sample, minimum } = performance.ranking;
      expect(sample).toBe(entry.total);
      expect(rank === null).toBe(sample < minimum);
      if (rank !== null) expect(rank).toBeLessThanOrEqual(ranked);
      expect(performance.firstTimeApproval.count).toBeLessThanOrEqual(performance.firstTimeApproval.reviewed);
    });

    it('shows their three logs side by side, each with its own figures and no total (D40)', async () => {
      const entry = await inBoth();
      const { projectIds } = both();
      const found = await viewer.getSubcontractorLogs(entry.key, { projectIds });
      expect(found.logs.map((l) => l.logType)).toEqual(['SD', 'MS', 'AB']);
      const material = found.logs.find((l) => l.logType === 'MS');
      const profile = await viewer.getSubcontractor(entry.key, both());
      expect(material).toMatchObject({ projectCount: 2, tiles: profile.tiles, performance: profile.performance });
      for (const log of found.logs) expect(log.performance === null).toBe(log.tiles.total === 0);
      await expectProblem(viewer.getSubcontractorLogs('no-such-firm', { projectIds }), 404, 'NOT_FOUND');
      await expectProblem(viewer.getSubcontractorLogs('(none)', { projectIds }), 404, 'NOT_FOUND');
    });

    it('their records and their dashboard on one project use the subcontractor filter', async () => {
      const entry = await inBoth();
      const profile = await viewer.getSubcontractor(entry.key, both());
      const records = await viewer.listPortfolioSubmittals({
        ...both(),
        subcontractor: [entry.key],
        pageSize: 200,
      });
      expect(records.total).toBe(entry.total);
      const first = profile.projects[0];
      const onProject = await viewer.getKpis(first?.projectId ?? '', {
        logType: 'MS',
        subcontractor: [entry.key],
      });
      expect(onProject.tiles).toEqual(first?.tiles);
    });

    it('treats spellings that differ in case, spaces and punctuation as one subcontractor', async () => {
      const entry = await inBoth();
      const variant = ` ${entry.name.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '  ')}. `;
      const records = await viewer.listPortfolioSubmittals({
        ...both(),
        subcontractor: [variant],
        pageSize: 200,
      });
      expect(records.total).toBe(entry.total);
      expect((await viewer.getSubcontractor(variant, both())).key).toBe(entry.key);
    });

    it('answers 404 for an unknown key and for "(none)", 400 for bad queries', async () => {
      await expectProblem(viewer.getSubcontractor('no-such-firm', both()), 404, 'NOT_FOUND');
      await expectProblem(viewer.getSubcontractor('(none)', both()), 404, 'NOT_FOUND');
      for (const query of ['subcontractor=x', 'logType=SD,MS', 'sort=rev']) {
        const response = await fetch(`${target.baseUrl}/portfolio/subcontractors?${query}`, {
          headers: target.roles.viewer,
        });
        expect(response.status, query).toBe(400);
      }
    });

    it('is per log type and ignores projects the caller cannot see', async () => {
      const sd = await viewer.listSubcontractors({ ...both(), logType: 'SD' });
      expect(sd.items).toEqual([]);
      const mine = await viewer.listSubcontractors({
        logType: 'MS',
        projectIds: [shared.projectId, 'not-mine'],
      });
      expect(mine.items.length).toBeGreaterThan(0);
      expect(mine.items.every((e) => e.projectCount === 1)).toBe(true);
    });
  });
}
