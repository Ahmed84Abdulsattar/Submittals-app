import { MonthReportSchema, type MonthReportIssue } from '@innovo/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_ID, createWorld, msSampleRows, projectOf, row, type World } from './reporting.fixture';

const MONTH = '2026-09';
const TEXT = { technicalIssues: 'Brackets late.', actionsTaken: 'Second supplier.', impactNotes: 'Five days.' };
const withDrawings = (dateSubmitted: string) => [
  ...msSampleRows(),
  row({ logType: 'SD', submittalRef: 'SD-1', consultantCode: 'A', dateSubmitted }),
];
const issue = (id: string, over: Partial<MonthReportIssue> = {}): MonthReportIssue => ({
  id,
  type: 'CONCERN',
  title: `Issue ${id}`,
  category: null,
  raisedOn: '2026-09-10',
  closedOn: null,
  resolution: null,
  actionsTaken: null,
  ...over,
});

describe('month-end report', () => {
  let world: World;
  const read = (canClose = true) => world.report.execute({ projectId: 'p1', month: MONTH, canClose });
  const save = (reason: string | null = null, text = TEXT) =>
    world.saveReport.execute({ projectId: 'p1', month: MONTH, text, reason, savedById: ADMIN_ID });
  const confirm = () => world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID });

  beforeEach(() => {
    world = createWorld('2026-10-01');
    world.add(projectOf('p1'));
  });

  it('is a draft with live issues and warnings, for admins only', async () => {
    world.issues.push(issue('in'), issue('old', { raisedOn: '2026-07-01' }));
    world.imports.pending = 3;
    const draft = await read();
    expect(draft).toMatchObject({ state: 'DRAFT', autoFreezeOn: null, versions: [], logs: [{ logType: 'MS', closedVersion: null }] });
    expect(draft.logs[0]?.tiles?.total).toBeGreaterThan(0);
    expect(draft.issues.map((i) => i.id)).toEqual(['in']);
    expect(draft.checklist.find((c) => c.id === 'ROWS_REVIEWED')).toMatchObject({ ok: false, count: 3 });
    await expect(read(false)).rejects.toMatchObject({ code: 'MONTH_NOT_CLOSED' });
  });

  it('confirming freezes text, issues and checklist with the figures; later changes to the issues do not show', async () => {
    world.issues.push(issue('in'));
    await save();
    await confirm();
    world.issues.length = 0;
    const frozen = await read(false);
    expect(frozen).toMatchObject({ state: 'FROZEN', text: TEXT, logs: [{ logType: 'MS', closedVersion: 1 }] });
    expect(frozen.issues.map((i) => i.id)).toEqual(['in']);
    expect(frozen.versions).toEqual([
      expect.objectContaining({ version: 1, trigger: 'CLOSE', frozenBy: { id: ADMIN_ID, name: `Name of ${ADMIN_ID}` } }),
    ]);
    expect(MonthReportSchema.shape.state.parse(frozen.state)).toBe('FROZEN');
  });

  it('a frozen text changes only with a reason, as a new version; the figures stay', async () => {
    await confirm();
    await expect(save()).rejects.toMatchObject({ code: 'RECLOSE_REASON_REQUIRED' });
    const changed = await save('The impact note was missing');
    expect(changed.versions.map((v) => [v.version, v.trigger])).toEqual([[2, 'RECLOSE'], [1, 'CLOSE']]);
    expect(changed.text).toEqual(TEXT);
    expect(changed.checklist.find((c) => c.id === 'REPORT_WRITTEN')?.ok).toBe(true);
    expect(world.store.all).toHaveLength(1);
  });

  it('a re-close carries the newest text into the next version', async () => {
    await save();
    await confirm();
    await world.reclose.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID, reason: 'Late returns' });
    const report = await read();
    expect(report.text).toEqual(TEXT);
    expect(report.versions.map((v) => v.reason)).toEqual(['Late returns', null]);
  });

  it('shows the figures that confirming then freezes', async () => {
    const tiles = (await read()).logs[0]?.tiles;
    await confirm();
    expect(world.store.all[0]?.snapshot.kpis.tiles).toEqual(tiles);
    expect((await read()).logs[0]?.tiles).toBeNull();
  });

  it('compares with the closed month before it, as a draft and once closed', async () => {
    expect((await read()).logs[0]?.change).toBeNull();
    await world.close.execute({ projectId: 'p1', month: '2026-07', closedById: ADMIN_ID });
    const draft = (await read()).logs[0];
    expect(draft?.change?.previousMonth).toBe('2026-07');
    const total = draft?.change?.figures.find((f) => f.id === 'TOTAL');
    expect(total?.now).toBe(draft?.tiles?.total);
    expect(total?.before).toBe(world.store.all[0]?.snapshot.kpis.tiles.total);
    await confirm();
    expect((await read()).logs[0]?.change).toEqual(draft?.change);
  });

  it('is written once every log of the month is closed, not after the first one', async () => {
    world.add(projectOf('p1'), withDrawings('2026-09-02'));
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID, logType: 'MS' });
    expect((await read()).state).toBe('DRAFT');
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID, logType: 'SD' });
    expect((await read()).versions).toHaveLength(1);
  });

  it('a log that only starts later does not keep the month open', async () => {
    world.add(projectOf('p1'), withDrawings('2026-10-01'));
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID, logType: 'MS' });
    const report = await read(false);
    expect(report).toMatchObject({ state: 'FROZEN', logs: [{ logType: 'MS', closedVersion: 1 }] });
  });

  it('a log that gets data for a closed month later reopens it for admins; others keep the closed report', async () => {
    await save();
    await confirm();
    world.add(projectOf('p1'), withDrawings('2026-09-02'));
    const reopened = await read();
    expect(reopened).toMatchObject({ state: 'DRAFT', text: TEXT, autoFreezeOn: null });
    expect(reopened.versions.map((v) => v.version)).toEqual([1]);
    expect((await read(false)).state).toBe('FROZEN');
    await confirm();
    expect((await read()).versions.map((v) => [v.version, v.trigger])).toEqual([[2, 'CLOSE'], [1, 'CLOSE']]);
  });

  it('refuses a draft text that arrives after the month was frozen meanwhile', async () => {
    const stateOf = world.report.stateOf.bind(world.report);
    world.report.stateOf = async (projectId, month) => {
      const state = await stateOf(projectId, month);
      world.report.stateOf = stateOf;
      await confirm();
      return state;
    };
    await expect(save()).rejects.toMatchObject({ code: 'RECLOSE_REASON_REQUIRED' });
  });

  it('takes notes for the running month, not for a later one', async () => {
    const input = { projectId: 'p1', text: TEXT, reason: null, savedById: ADMIN_ID };
    expect((await world.saveReport.execute({ ...input, month: '2026-10' }))).toMatchObject({
      state: 'DRAFT',
      logs: [{ tiles: null }],
    });
    await expect(world.saveReport.execute({ ...input, month: '2026-11' })).rejects.toMatchObject({ code: 'MONTH_NOT_ENDED' });
  });
});

describe('month-end job', () => {
  const awaitingOf = async (world: World, month: string) =>
    (await world.awaitingClose.execute()).items.find((i) => i.month === month);

  it('drafts the month that ended, leaves five days, then freezes it without a person', async () => {
    const world = createWorld('2026-10-01');
    world.add(projectOf('p1'));
    expect(await world.monthEnd.execute()).toMatchObject({ drafted: 1, frozen: 0 });
    expect((await awaitingOf(world, MONTH))?.autoFreezeOn).toBe('2026-10-06');
    world.setToday('2026-10-05');
    expect(await world.monthEnd.execute()).toMatchObject({ drafted: 0, frozen: 0 });
    world.setToday('2026-10-06');
    expect(await world.monthEnd.execute()).toMatchObject({ drafted: 0, frozen: 1, failed: [] });
    const report = await world.report.execute({ projectId: 'p1', month: MONTH, canClose: false });
    expect(report.versions).toEqual([expect.objectContaining({ version: 1, trigger: 'AUTO', frozenBy: null })]);
    expect(world.store.all[0]?.snapshot).toMatchObject({ trigger: 'AUTO', closedById: null, version: 1 });
    expect(await world.monthEnd.execute()).toMatchObject({ drafted: 0, frozen: 0 });
  });

  it('never touches older open months', async () => {
    const world = createWorld('2026-10-01');
    world.add(projectOf('p1'));
    const older = (await world.awaitingClose.execute()).items.filter((i) => i.month < MONTH);
    expect(older.length).toBeGreaterThan(0);
    await world.monthEnd.execute();
    world.setToday('2026-10-20');
    await world.monthEnd.execute();
    expect((await world.awaitingClose.execute()).items.filter((i) => i.month < MONTH)).toEqual(older);
  });

  it('a worker that was down still drafts until the 5th, with the full five days from that day', async () => {
    const world = createWorld('2026-10-04');
    world.add(projectOf('p1'));
    await world.monthEnd.execute();
    expect((await awaitingOf(world, MONTH))?.autoFreezeOn).toBe('2026-10-09');
  });

  it('after the 5th nothing is drafted: the first use of the app never freezes a month by itself', async () => {
    const world = createWorld('2026-10-20');
    world.add(projectOf('p1'));
    expect(await world.monthEnd.execute()).toMatchObject({ drafted: 0, frozen: 0 });
    expect((await awaitingOf(world, MONTH))?.autoFreezeOn).toBeNull();
  });

  it('keeps a text written before the 1st, and a log an admin already closed', async () => {
    const world = createWorld('2026-09-28');
    world.add(projectOf('p1'), withDrawings('2026-09-02'));
    await world.saveReport.execute({ projectId: 'p1', month: MONTH, text: TEXT, reason: null, savedById: ADMIN_ID });
    world.setToday('2026-10-01');
    await world.monthEnd.execute();
    await world.close.execute({ projectId: 'p1', month: MONTH, closedById: ADMIN_ID, logType: 'MS' });
    world.setToday('2026-10-06');
    await world.monthEnd.execute();
    expect(world.store.all.map((w) => [w.snapshot.logType, w.snapshot.trigger])).toEqual([['MS', 'CLOSE'], ['SD', 'AUTO']]);
    expect((await world.report.execute({ projectId: 'p1', month: MONTH, canClose: false })).text).toEqual(TEXT);
  });

  it("one project's failure does not stop the others", async () => {
    const world = createWorld('2026-10-01');
    world.add(projectOf('p1'));
    world.add(projectOf('p2'));
    await world.monthEnd.execute();
    world.setToday('2026-10-06');
    const present = world.ports.reader.presentLatestRows;
    world.ports.reader.presentLatestRows = (id, logType, asOf) =>
      id === 'p1' ? Promise.reject(new Error('database is busy')) : present(id, logType, asOf);
    const run = await world.monthEnd.execute();
    expect(run.frozen).toBe(1);
    expect(run.failed.map((f) => f.code)).toEqual(['P1']);
  });
});
