import { addDays, type LogType } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kpiChecker } from './kpi-checks';
import type { RawQuery, Reader } from './register-checks';
import { baseSettings, seedWorld, startRegisterWorld, START_DAY, unifiedRecords, type RegisterWorld } from './register-world';

/**
 * ADR-0030 "Proof" 2: GET /portfolio/kpis and the three subcontractor endpoints answer from the KPI digests exactly what
 * they answered from every row (test/support/reference-kpis.ts): unfiltered (stored digests) and for each filter alone
 * (digests computed project by project), on every log type; again after the day, the review days, the rejection target,
 * a subcontractor merge, the Lists, a correction or another sync changed; and as a member of one project (row-level
 * security). One case ties the two copies of the live-row rule (`kpiDigestOfLog` in submittals, `effectiveRowsOf` in
 * reporting): a log with removed rows, retired legacy rows, an active and a conflicting correction. The data set is the
 * register index suites' (register-world.ts).
 */

const LOG_TYPES: readonly LogType[] = ['SD', 'MS', 'AB'];
const SINGLE: readonly RawQuery[] = [
  {}, { discipline: ['STR'] }, { discipline: ['ARC', 'OT'] }, { group: ['1. Structure'] }, { category: ['1.04 Concrete Works'] },
  { category: ['Unknown Cat'] }, { location1: ['Tower A'] }, { location2: ['(not set)'] }, { location3: ['Level 2'] },
  { from: '2026-09-15' }, { to: '2026-09-15' }, { from: '2026-09-20', to: '2026-10-19' },
];
/** The subcontractor filter exists on the dashboard only (a subcontractor page is one subcontractor). */
const DASHBOARD_ONLY: readonly RawQuery[] = [{ subcontractor: ['Alpha Co'] }, { subcontractor: ['(none)', 'gulf stl'] }];

describe('KPI digest equivalence (ADR-0030, PostgreSQL)', () => {
  let world: RegisterWorld;
  let check: ReturnType<typeof kpiChecker>;
  let admin: Reader;

  /** Every endpoint, unfiltered, on every log type (and narrowed to one project). */
  const expectSameUnfiltered = async (reader: Reader): Promise<void> => {
    for (const logType of LOG_TYPES) {
      expect(await check.portfolio(reader, { logType })).toBe(true);
      expect(await check.subcontractors(reader, { logType })).toBe(true);
    }
    expect(await check.portfolio(reader, { logType: 'SD', projectIds: [reader.visible[0] ?? ''] })).toBe(true);
  };

  beforeAll(async () => {
    world = await startRegisterWorld();
    await seedWorld(world);
    check = kpiChecker(world);
    const user = await world.db.prisma.user.findFirstOrThrow({ where: { email: 'admin@innovogroup.com' } });
    admin = { userId: user.id, role: 'ADMIN', visible: world.projectIds };
  }, 600_000);
  afterAll(async () => world?.close());

  it('answers the same unfiltered, from the stored digests', async () => {
    await expectSameUnfiltered(admin);
  });

  it('answers the same for every filter alone, on every log type', async () => {
    let compared = 0;
    for (const logType of LOG_TYPES) {
      for (const filter of SINGLE) {
        if (await check.portfolio(admin, { logType, ...filter })) compared += 1;
        await check.subcontractors(admin, { logType, ...filter });
      }
      for (const filter of DASHBOARD_ONLY) if (await check.portfolio(admin, { logType, ...filter })) compared += 1;
    }
    expect(compared).toBe(LOG_TYPES.length * (SINGLE.length + DASHBOARD_ONLY.length) - 3);
  });

  it('answers the same after the business day moves on', async () => {
    world.setDay(addDays(START_DAY, 1));
    await expectSameUnfiltered(admin);
    await check.portfolio(admin, { logType: 'SD', from: '2026-09-20' });
  });

  it('answers the same after review days, the rejection target, a subcontractor merge and a Lists change', async () => {
    const [first = '', second = ''] = world.projectIds;
    world.settings.set(first, baseSettings(21, 10));
    await expectSameUnfiltered(admin);
    world.settings.set(second, { ...baseSettings(), rejectionTarget: 0.25 });
    await expectSameUnfiltered(admin);
    world.settings.set(second, { ...baseSettings(), subcontractorAliases: [{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' }] });
    await expectSameUnfiltered(admin);
    const lists = baseSettings();
    world.settings.set(first, { ...lists, categories: [...lists.categories, { name: 'Unknown Cat', group: '9. Other', groupCode: 'O', defaultDiscipline: 'ARC' }] });
    await expectSameUnfiltered(admin);
    await check.portfolio(admin, { logType: 'SD', group: ['9. Other'] });
  });

  it('answers the same after a correction and after another sync', async () => {
    const tm = await world.h.user('TECHNICAL_MANAGER');
    const row = await world.db.prisma.submittalRow.findFirstOrThrow({
      where: { projectId: world.h.projectId, logType: 'SD', revisionState: 'L', removedAt: null, retiredAt: null, source: 'UNIFIED' },
      orderBy: { submittalRef: 'asc' },
    });
    const body = { field: 'consultantCode', value: 'D', reason: 'Consultant letter not typed in the log.' };
    expect((await tm.client.post(`/projects/${world.h.projectId}/submittals/${row.id}/corrections`, body)).status).toBe(201);
    await expectSameUnfiltered(admin);
    await world.sync(world.projectIds[1] ?? '', 'MS', unifiedRecords(78, 'MS', 20));
    await expectSameUnfiltered(admin);
  });

  it('the stored digest keeps the live-row rule of reporting: removed, retired, corrected and conflicting rows', async () => {
    const projectId = world.h.projectId;
    const tm = await world.h.user('TECHNICAL_MANAGER');
    const kept = unifiedRecords(1, 'SD', 25);
    await world.sync(projectId, 'SD', kept);
    const live = { projectId, logType: 'SD' as const, removedAt: null, retiredAt: null, source: 'UNIFIED' as const };
    const [first, second] = await world.db.prisma.submittalRow.findMany({ where: live, orderBy: { submittalRef: 'desc' }, take: 2 });
    for (const [row, field, value] of [[first, 'remarks', 'Typed in the app'], [second, 'consultantCode', 'A']] as const) {
      const body = { field, value, reason: 'Left out of the file by mistake.' };
      expect((await tm.client.post(`/projects/${projectId}/submittals/${row?.id ?? ''}/corrections`, body)).status).toBe(201);
    }
    const changed = kept.map((r) => (r.rowKey === first?.rowKey ? { ...r, data: { ...r.data, remarks: 'Changed in Excel' } } : r));
    await world.sync(projectId, 'SD', changed);
    const statuses = await world.db.prisma.correction.findMany({ where: { projectId }, select: { status: true } });
    expect(statuses.map((c) => c.status)).toEqual(expect.arrayContaining(['ACTIVE', 'CONFLICT']));
    expect(await world.db.prisma.submittalRow.count({ where: { projectId, logType: 'SD', removedAt: { not: null } } })).toBeGreaterThan(0);
    expect(await world.db.prisma.submittalRow.count({ where: { projectId, logType: 'SD', retiredAt: { not: null } } })).toBeGreaterThan(0);
    expect(await check.portfolio(admin, { logType: 'SD' })).toBe(true);
    expect(await check.portfolio(admin, { logType: 'SD', projectIds: [projectId] })).toBe(true);
    expect(await check.subcontractors(admin, { logType: 'SD' })).toBe(true);
  });

  it('answers the same as a member of one project (row-level security)', async () => {
    const viewer = await world.h.user('VIEWER');
    const member: Reader = { userId: viewer.id, role: 'VIEWER', visible: [world.h.projectId] };
    await expectSameUnfiltered(member);
    await check.portfolio(member, { logType: 'SD', discipline: ['STR'] });
  });
});
