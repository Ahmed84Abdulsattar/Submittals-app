// @vitest-environment node
import 'fake-indexeddb/auto';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpApiClient } from '@/shared/api/http-api-client';
import { createHandlers } from './handlers';
import { createIndexedDbStore } from './store';

/** The demo data (D40-D42): an As Built log for two projects and subcontractors that work on several projects. */
const BASE_URL = 'http://localhost:3000/api';
const now = () => new Date('2026-10-19T09:00:00.000Z');
const server = setupServer(...createHandlers({ store: createIndexedDbStore('test-seed'), now }));
const admin = new HttpApiClient(BASE_URL, undefined, { 'x-mock-user': 'u-admin' });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const projectByCode = async (code: string) => {
  const found = (await admin.listProjects('AB')).items.find((p) => p.code === code);
  if (found === undefined) throw new Error(`demo project ${code} missing`);
  return found;
};

describe('demo seed', () => {
  it('gives Tower Residences and Marina Heights an As Built log of their own', async () => {
    const tower = await projectByCode('i128');
    expect(tower.logTypes).toEqual(['SD', 'MS', 'AB']);
    expect(tower.total).toBeGreaterThan(0);
    const marina = await projectByCode('i125');
    expect(marina.logTypes).toEqual(['SD', 'AB']);
    expect(marina.total).toBeGreaterThan(0);
    expect(marina.total).toBeLessThan(tower.total);
    const rows = await admin.listSubmittals(tower.id, { logType: 'AB', pageSize: 200 });
    expect(
      rows.items.every((r) => r.logType === 'AB' && r.submittalRef.startsWith('i128-AB-')),
    ).toBe(true);
    expect((await admin.getProject(tower.id)).sourceFiles.AB?.fileName).toBe(
      'i128 - As Built Log.xlsx',
    );
  });

  it('maps discipline variants to the 9 canonical codes; an unknown one counts as Others (D48)', async () => {
    const marina = await projectByCode('i125');
    const rows = (await admin.listSubmittals(marina.id, { logType: 'SD', pageSize: 200 })).items;
    const disciplineOf = (category: string) => rows.find((r) => r.category === category)?.discipline;
    expect(disciplineOf('1.09 Structural Steel')).toBe('STU');
    expect(disciplineOf('5.03 Hardscape')).toBe('LAN');
    expect(disciplineOf('3.09 Joinery')).toBe('INT');
    expect(disciplineOf('3.13 FF&E and Furnishings')).toBe('OT');
    expect(disciplineOf('2.01 Curtain Wall, Windows & Glazing')).toBe('BMU');
    const canonical = ['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT'];
    for (const row of rows) expect(canonical).toContain(row.discipline);
    const warnings = await admin.listRowWarnings(marina.id, {
      logType: 'SD',
      code: ['UNKNOWN_DISCIPLINE'],
    });
    expect(warnings.total).toBeGreaterThan(0);
  });

  it('seeds company-wide issues and lessons learned (D46)', async () => {
    expect((await admin.listIssues()).total).toBeGreaterThan(0);
    expect((await admin.listLessons()).total).toBeGreaterThan(0);
  });

  it('seeds a lesson for every step of the review (ADR-0022)', async () => {
    const engineer = new HttpApiClient(BASE_URL, undefined, { 'x-mock-user': 'u-eng' });
    const own = (await engineer.listLessons()).items.map((l) => l.status);
    expect(own).toEqual(expect.arrayContaining(['DRAFT', 'CHANGES_REQUESTED', 'APPROVED']));
    const waiting = (await admin.listLessons({ review: 'waiting' })).items;
    expect(waiting.map((l) => l.status).sort()).toEqual(['APPROVED', 'IN_REVIEW']);
    expect(waiting.find((l) => l.status === 'APPROVED')?.pendingChange?.proposedBy.id).toBe('u-eng');
  });

  it('seeds the ideas board with ideas, comments and votes (ADR-0021)', async () => {
    const { items } = await admin.listIdeas();
    expect(items.map((i) => [i.status, i.voteCount, i.commentCount, i.votedByMe])).toEqual([
      ['UNDER_REVIEW', 3, 2, true],
      ['ACCEPTED', 1, 1, false],
      ['NEW', 0, 0, false],
    ]);
  });

  it('has subcontractors spelled differently across projects, shown as one firm', async () => {
    const { items } = await admin.listSubcontractors({ logType: 'SD' });
    const nasr = items.find((e) => e.key === 'alnasrcontracting');
    expect(nasr?.projectCount).toBe(2);
    expect(nasr?.aliases).toEqual(
      expect.arrayContaining(['Al Nasr Contracting LLC', 'AL NASR CONTRACTING L.L.C.']),
    );
    const profile = await admin.getSubcontractor('alnasrcontracting', { logType: 'SD' });
    expect(profile.projects.map((p) => p.code).sort()).toEqual(['i125', 'i128']);
    const material = await admin.listSubcontractors({ logType: 'MS' });
    expect(material.items.some((e) => e.projectCount >= 2 && e.aliases.length >= 2)).toBe(true);
  });
});
