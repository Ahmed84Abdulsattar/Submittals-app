import type { FilterOptions } from '@innovo/contracts';
import { addDays, type LogType } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checker, randomQuery, type RawQuery, type Reader } from './register-checks';
import { baseSettings, seeded, seedWorld, startRegisterWorld, START_DAY, unifiedRecords, type RegisterWorld } from './register-world';

/**
 * ADR-0029 "Proof" 1 and 2: the register paged in SQL over the register index answers exactly what the in-memory
 * register answered (test/support/reference-register.ts): pages, totals, order, filter options and export rows, for
 * every filter alone and in pairs, every sort both ways, page sizes 1 / 7 / 50 / 200, a page past the end, the
 * retired / removed combinations and 300 random queries; again after the day, the settings, a correction or a sync
 * changed; and as a member of one project (row-level security).
 */

const LOG_TYPES: readonly LogType[] = ['SD', 'MS', 'AB'];
const SORTS = ['submittalRef', 'rev', 'logType', 'discipline', 'category', 'group', 'subcontractor', 'status', 'plannedSubmissionDate',
  'dateSubmitted', 'dateReturned', 'dueDate', 'daysUnderReview', 'overdueDays', 'submissionDelayDays'];
const SINGLE: readonly RawQuery[] = [
  {}, { revisionState: ['S'] }, { revisionState: ['L', 'S', 'X'] }, { revisionState: ['X'] }, { status: ['UR'] }, { status: ['NS', 'B', 'TR'] },
  { discipline: ['STU'] }, { discipline: ['OT'] }, { group: [' 1.  STRUCTURE'] }, { category: ['?'] }, { category: ['2.01 joinery'] },
  { subcontractor: ['alpha'] }, { subcontractor: ['Gulf Steel'] }, { subcontractor: ['(none)'] }, { subcontractor: ['ΩMEGA'] },
  { from: '2026-09-15' }, { to: '2026-09-15' }, { from: '2026-09-20', to: '2026-10-19' }, { overdue: 'true' }, { overdueMin: '8' },
  { overdueMax: '7' }, { overdueMin: '8', overdueMax: '14' }, { lateVsPlan: 'true' }, { rejectedTwice: 'true' },
  { lookAhead: 'SUBMIT_14' }, { lookAhead: 'SUBMIT_28' }, { lookAhead: 'RETURN_14' }, { lookAhead: 'RETURN_28' },
  { q: 'FAÇADE' }, { q: 'sd-00' }, { q: ' #3 ' }, { q: 'twin' }, { includeRetired: 'true' }, { includeRemoved: 'true' },
];
const LOCATIONS: readonly RawQuery[] = [{ location1: ['tower A'] }, { location2: ['(not set)'] }, { location3: ['niveau é'] }];

describe('register index equivalence (ADR-0029, PostgreSQL)', () => {
  let world: RegisterWorld;
  let check: ReturnType<typeof checker>;
  let admin: Reader;
  let opts: Record<LogType, FilterOptions>;

  const allOptions = async (reader: Reader): Promise<Record<LogType, FilterOptions>> => ({
    SD: await check.options(reader, 'SD'),
    MS: await check.options(reader, 'MS'),
    AB: await check.options(reader, 'AB'),
  });
  /** `count` random queries the contract accepts (a refused one is drawn again). */
  const expectRandomRound = async (seed: number, count: number, reader = admin): Promise<void> => {
    const rand = seeded(seed);
    for (let done = 0; done < count; ) if (await check.page(reader, randomQuery(rand, opts, reader.visible))) done += 1;
  };
  const expectAccepted = async (reader: Reader, raw: RawQuery): Promise<void> => {
    expect(await check.page(reader, raw), `refused: ${JSON.stringify(raw)}`).toBe(true);
  };

  beforeAll(async () => {
    world = await startRegisterWorld();
    await seedWorld(world);
    check = checker(world);
    const user = await world.db.prisma.user.findFirstOrThrow({ where: { email: 'admin@innovogroup.com' } });
    admin = { userId: user.id, role: 'ADMIN', visible: world.projectIds };
    // Rows removed from the file: the first project's SD file again without its last five Refs.
    await world.sync(world.projectIds[0] ?? '', 'SD', unifiedRecords(1, 'SD', 25));
    opts = await allOptions(admin);
  }, 600_000);
  afterAll(async () => world?.close());

  it('answers every filter alone, on every log type', async () => {
    for (const logType of LOG_TYPES)
      for (const filter of [...SINGLE, ...(logType === 'MS' ? [] : LOCATIONS)]) await expectAccepted(admin, { logType, ...filter, pageSize: '200' });
  });

  it('answers every pair of filters (pairs the contract refuses, e.g. `from` after `to`, are skipped)', async () => {
    let compared = 0;
    for (const a of SINGLE)
      for (const b of SINGLE) if (await check.page(admin, { logType: 'SD', revisionState: ['L', 'S', 'X'], ...a, ...b, pageSize: '200' })) compared += 1;
    expect(compared).toBeGreaterThan(SINGLE.length * SINGLE.length - 20);
  });

  it('sorts by every field in both directions, on every page size, past the end too', async () => {
    for (const field of SORTS)
      for (const sort of [field, `-${field}`])
        for (const [pageSize, page] of [['1', '1'], ['7', '2'], ['50', '1'], ['200', '1'], ['50', '99']] as const)
          await expectAccepted(admin, { logType: pick3(field), sort, pageSize, page, includeRetired: 'true', includeRemoved: 'true', revisionState: ['L', 'S', 'X'] });
  });

  it('answers the four retired / removed combinations and narrowed projects', async () => {
    for (const includeRetired of ['true', 'false'])
      for (const includeRemoved of ['true', 'false']) await expectAccepted(admin, { logType: 'SD', includeRetired, includeRemoved, pageSize: '200' });
    await expectAccepted(admin, { logType: 'SD', projectIds: [world.projectIds[2] ?? ''], pageSize: '200' });
  });

  it('exports the same sheet rows, one project at a time (ADR-0031: no portfolio export)', async () => {
    for (const projectId of world.projectIds)
      for (const logType of LOG_TYPES) expect(await check.project(admin, projectId, { logType, sort: '-dueDate', includeRemoved: 'true' })).toBe(true);
    expect(await check.project(admin, world.h.projectId, { logType: 'SD', q: 'nothing matches this' })).toBe(true);
  });

  it('answers 300 random queries', async () => {
    await expectRandomRound(20261218, 300);
  });

  it('answers the same after the business day moves on', async () => {
    world.setDay(addDays(START_DAY, 1));
    opts = await allOptions(admin);
    await expectRandomRound(1, 60);
  });

  it('answers the same after review days, a subcontractor merge and a Lists change', async () => {
    const [first = '', second = ''] = world.projectIds;
    world.settings.set(first, baseSettings(21, 10));
    await expectRandomRound(2, 40);
    world.settings.set(second, { ...baseSettings(), subcontractorAliases: [{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' }] });
    opts = await allOptions(admin);
    await expectRandomRound(3, 40);
    const lists = baseSettings();
    world.settings.set(first, { ...lists, categories: [...lists.categories, { name: 'Unknown Cat', group: '9. Other', groupCode: 'O', defaultDiscipline: 'ARC' }] });
    opts = await allOptions(admin);
    await expectRandomRound(4, 40);
  });

  it('answers the same after a correction and after another sync', async () => {
    const tm = await world.h.user('TECHNICAL_MANAGER');
    const row = await world.db.prisma.submittalRow.findFirstOrThrow({
      where: { projectId: world.h.projectId, logType: 'SD', revisionState: 'L', removedAt: null, retiredAt: null, source: 'UNIFIED' },
      orderBy: { submittalRef: 'asc' },
    });
    const body = { field: 'subcontractor', value: 'Corrected Sub LLC', reason: 'Subcontractor typed in the wrong column.' };
    expect((await tm.client.post(`/projects/${world.h.projectId}/submittals/${row.id}/corrections`, body)).status).toBe(201);
    opts = await allOptions(admin);
    await expectRandomRound(5, 40);
    await world.sync(world.projectIds[1] ?? '', 'MS', unifiedRecords(77, 'MS', 20));
    opts = await allOptions(admin);
    await expectRandomRound(6, 40);
  });

  it('answers the register, options and export of one project through the same path (ADR-0029 B6)', async () => {
    const rand = seeded(20261219);
    let compared = 0;
    for (const projectId of world.projectIds) {
      for (const logType of LOG_TYPES) if (await check.project(admin, projectId, { logType, pageSize: '200', includeRetired: 'true' })) compared += 1;
      for (let n = 0; n < 30; n++) if (await check.project(admin, projectId, randomQuery(rand, opts, []))) compared += 1;
    }
    expect(compared).toBeGreaterThan(world.projectIds.length * 25);
  });

  it('answers the same as a member of one project (row-level security)', async () => {
    const viewer = await world.h.user('VIEWER');
    const member: Reader = { userId: viewer.id, role: 'VIEWER', visible: [world.h.projectId] };
    for (const logType of LOG_TYPES) await check.options(member, logType);
    await expectRandomRound(7, 40, member);
    for (const logType of LOG_TYPES) expect(await check.project(member, world.h.projectId, { logType, sort: '-status' })).toBe(true);
  });
});

/** Spreads the sort checks over the three log types. */
function pick3(field: string): LogType {
  return LOG_TYPES[field.length % 3] ?? 'SD';
}
