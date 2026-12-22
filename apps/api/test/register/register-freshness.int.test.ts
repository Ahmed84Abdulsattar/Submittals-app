import { CorrectionSchema } from '@innovo/contracts';
import { addDays, applyCorrections, digestOf, type LogType } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RebuildRegisterIndex, SubmittalLog, SubmittalReports } from '../../src/modules/submittals';
import { ReclassifyLog } from '../../src/modules/submittals/application/reclassify';
import { RegisterIndexScanJob } from '../../src/modules/submittals/application/jobs';
import { isFresh, wantedStampOf } from '../../src/modules/submittals/application/register-freshness';
import { REGISTER_INDEX_STORE, type RegisterIndexStore } from '../../src/modules/submittals/application/register-index.port';
import { actorContext } from '../../src/platform/actor-context';
import { JOB_QUEUE } from '../../src/platform/jobs';
import type { InMemoryJobQueue } from '../../src/platform/jobs/testing';
import { asSystem } from '../db/system-actor';
import { checker, type Reader } from './register-checks';
import { baseSettings, legacyRecords, START_DAY, startRegisterWorld, unifiedRecords, type RegisterWorld } from './register-world';

/**
 * ADR-0029 "Proof" 4: after every write use case the log's register index is fresh without the guard having to work;
 * a stale index (by version, settings, day or rules revision) is built again before a read answers, and the answer then
 * equals the reference; the scan job and the CLI's rebuild bring every log up to date.
 * ADR-0030 "Proof" 3: whenever the index is fresh, the stored KPI digest equals `digestOf` over a fresh load of the log
 * (the rows `reporting` reads: not retired, corrections applied), after JSON; a missing digest or one of another revision
 * makes the log stale.
 */
describe('register index freshness (ADR-0029, PostgreSQL)', () => {
  let world: RegisterWorld;
  let store: RegisterIndexStore;
  let check: ReturnType<typeof checker>;
  let admin: Reader;
  let projectId = '';

  /** The stamp of each asked log against what a read now wants. */
  const freshness = async (logType: LogType, projectIds: readonly string[] = [projectId]): Promise<boolean[]> => {
    const states = await actorContext.runAsSystem(() => store.stampsOf(projectIds, logType));
    return projectIds.map((id) => {
      const state = states.find((s) => s.projectId === id);
      const settings = world.settings.get(id) ?? baseSettings();
      return state === undefined || isFresh(state, wantedStampOf(settings, world.today()));
    });
  };
  /** `digestOf` over the log as `reporting` reads it, through JSON as the table keeps it. */
  const computedDigest = async (id: string | null, logType: LogType) => {
    const reports = world.h.app.get(SubmittalReports);
    const data = id === null ? { rows: [], corrections: [] } : await actorContext.runAsSystem(() => reports.loadProjectRows(id, logType, 'fresh'));
    const rows = data.rows.filter((r) => !r.retired).map((r) => applyCorrections(r, r.rowKey, data.corrections).row);
    const settings = (id === null ? undefined : world.settings.get(id)) ?? baseSettings();
    return JSON.parse(JSON.stringify(digestOf({ rows, settings }, { today: world.today(), filter: { logTypes: [logType] } })));
  };
  /** A log without a stored digest has no rows: the digest of no rows. */
  const expectStoredDigests = async (logType: LogType, projectIds: readonly string[]) => {
    const stored = await actorContext.runAsSystem(() => store.kpiDigestsOf(projectIds, logType));
    for (const id of projectIds) {
      const digest = stored.find((s) => s.projectId === id)?.digest ?? (await computedDigest(null, logType));
      expect(digest, `${id} ${logType}`).toEqual(await computedDigest(id, logType));
    }
  };
  const expectFresh = async (logType: LogType, projectIds: readonly string[] = [projectId]) => {
    expect(await freshness(logType, projectIds)).not.toContain(false);
    await expectStoredDigests(logType, projectIds);
  };
  const log = () => world.h.app.get(SubmittalLog);

  beforeAll(async () => {
    world = await startRegisterWorld();
    store = world.h.app.get<RegisterIndexStore>(REGISTER_INDEX_STORE);
    check = checker(world);
    projectId = world.h.projectId;
    const user = await world.db.prisma.user.findFirstOrThrow({ where: { email: 'admin@innovogroup.com' } });
    admin = { userId: user.id, role: 'ADMIN', visible: world.projectIds };
  }, 300_000);
  afterAll(async () => world?.close());

  it('is fresh after a first and a second sync, a legacy retirement and its undo', async () => {
    await world.sync(projectId, 'SD', unifiedRecords(1, 'SD', 12));
    await expectFresh('SD');
    await world.sync(projectId, 'SD', unifiedRecords(2, 'SD', 10));
    await expectFresh('SD');
    const legacyKey = `${projectId}:SD:legacy`;
    await world.sync(projectId, 'SD', legacyRecords(5, await world.fileOf(projectId, legacyKey, 'SD')), legacyKey);
    await expectFresh('SD');
    const run = crypto.randomUUID();
    await actorContext.runAsSystem(() => log().retireLegacyRows(projectId, 'SD', run));
    await expectFresh('SD');
    await actorContext.runAsSystem(() => log().restoreLegacyRows(projectId, 'SD', run));
    await expectFresh('SD');
  });

  it('is fresh after a correction and its withdrawal', async () => {
    const tm = (await world.h.user('TECHNICAL_MANAGER')).client;
    const row = await world.db.prisma.submittalRow.findFirstOrThrow({ where: { projectId, logType: 'SD', removedAt: null, retiredAt: null, source: 'UNIFIED' } });
    const body = { field: 'remarks', value: 'Typed in the app', reason: 'The remark was left out of the file.' };
    const created = CorrectionSchema.parse((await tm.post(`/projects/${projectId}/submittals/${row.id}/corrections`, body)).body);
    await expectFresh('SD');
    expect((await tm.post(`/projects/${projectId}/corrections/${created.id}/withdraw`, { reason: 'Wrong row, withdrawing this.' })).status).toBeLessThan(300);
    await expectFresh('SD');
  });

  it('is fresh after a file purge and after a reclassification', async () => {
    const file = await world.fileOf(projectId, `${projectId}:MS`, 'MS');
    await world.sync(projectId, 'MS', unifiedRecords(3, 'MS', 8));
    await actorContext.runAsSystem(() => log().purgeFileRows(file));
    await expectFresh('MS');
    await world.db.prisma.submittalRow.updateMany({ where: { projectId, logType: 'SD' }, data: { discipline: 'STR' } });
    expect(await freshness('SD')).toEqual([false]);
    await asSystem(world.h.app.get(ReclassifyLog, { strict: false })).execute(projectId, 'SD');
    await expectFresh('SD');
  });

  it('builds a log stale by version, settings, day or rules revision before it answers', async () => {
    const page = { logType: 'SD', pageSize: '200', includeRetired: 'true', includeRemoved: 'true', revisionState: ['L', 'S', 'X'] };
    await world.db.prisma.submittalRow.updateMany({ where: { projectId, logType: 'SD', rev: 0 }, data: { remarks: 'Changed behind the app' } });
    expect(await freshness('SD')).toEqual([false]);
    await check.page(admin, page);
    await expectFresh('SD');
    world.settings.set(projectId, baseSettings(30, 5));
    expect(await freshness('SD')).toEqual([false]);
    await check.page(admin, page);
    world.setDay(addDays(START_DAY, 1));
    expect(await freshness('SD')).toEqual([false]);
    await check.page(admin, page);
    await world.db.prisma.$executeRaw`UPDATE register_logs SET rules_revision = 0`;
    expect(await freshness('SD')).toEqual([false]);
    await check.options(admin, 'SD');
    await expectFresh('SD');
  });

  it('builds a log again whose KPI digest is missing or of another revision before it answers (ADR-0030)', async () => {
    const reports = world.h.app.get(SubmittalReports);
    await world.db.prisma.$executeRaw`UPDATE register_logs SET kpi_digest = NULL`;
    expect(await freshness('SD')).toEqual([false]);
    await actorContext.runAsSystem(() => reports.kpiDigests([projectId], 'SD'));
    await expectFresh('SD');
    await world.db.prisma.$executeRaw`UPDATE register_logs SET digest_revision = 0`;
    expect(await freshness('SD')).toEqual([false]);
    const digests = await actorContext.runAsSystem(() => reports.kpiDigests([projectId], 'SD'));
    await expectFresh('SD');
    expect(JSON.parse(JSON.stringify(digests.get(projectId)))).toEqual(await computedDigest(projectId, 'SD'));
  });

  it('answers the newer, consistent state when a sync writes between two reads', async () => {
    await check.page(admin, { logType: 'SD', pageSize: '7' });
    await world.sync(projectId, 'SD', unifiedRecords(4, 'SD', 9));
    await expectFresh('SD');
    await check.page(admin, { logType: 'SD', pageSize: '7' });
  });

  it('the scan job and the rebuild of the CLI bring every log up to date', async () => {
    for (const [i, id] of world.projectIds.entries()) await world.sync(id, 'AB', unifiedRecords(40 + i, 'AB', 6));
    world.setDay(addDays(START_DAY, 2));
    expect(await freshness('AB', world.projectIds)).toEqual([false, false, false]);
    const queue = world.h.app.get<InMemoryJobQueue>(JOB_QUEUE);
    queue.pending.length = 0;
    await queue.send(RegisterIndexScanJob, {});
    await queue.drain();
    await expectFresh('AB', world.projectIds);
    world.setDay(addDays(START_DAY, 3));
    const rebuild = world.h.app.get(RebuildRegisterIndex, { strict: false });
    const stale = await actorContext.runAsSystem(() => rebuild.execute('stale'));
    expect(stale.built).toBe(stale.logs);
    await expectFresh('AB', world.projectIds);
    const all = await actorContext.runAsSystem(() => rebuild.execute('all'));
    expect(all.built).toBe(all.logs);
  });
});
