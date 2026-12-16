import { describe, expect, it } from 'vitest';
import { ADMIN_ID, createWorld, projectOf } from './reporting.fixture';

describe('closing the old months together (ADR-0010 A5)', () => {
  const reason = 'Months from before the app was used';
  const setup = () => {
    const world = createWorld('2026-11-03');
    world.add(projectOf('p1'));
    return world;
  };

  it('closes every waiting month up to the chosen one, marked as a baseline with the reason', async () => {
    const world = setup();
    await world.close.execute({ projectId: 'p1', month: '2026-08', closedById: ADMIN_ID });
    const { months } = await world.baseline.execute({ projectId: 'p1', upTo: '2026-09', reason, closedById: ADMIN_ID });
    expect(months).toEqual([...months].sort());
    expect(months).not.toContain('2026-08');
    expect(months.at(-1)).toBe('2026-09');
    const made = world.store.all.filter((w) => w.snapshot.month !== '2026-08').map((w) => w.snapshot);
    expect(new Set(made.map((s) => `${s.trigger} ${s.version} ${s.reason}`))).toEqual(new Set([`BASELINE 1 ${reason}`]));
    expect((await world.awaitingClose.execute()).items.map((i) => i.month)).toEqual(['2026-10']);
    const report = await world.report.execute({ projectId: 'p1', month: '2026-09', canClose: false });
    expect(report).toMatchObject({ state: 'FROZEN', versions: [{ trigger: 'BASELINE', reason }] });
  });

  it('refuses the running month and a second run over the same months', async () => {
    const world = setup();
    const close = (upTo: string) => world.baseline.execute({ projectId: 'p1', upTo, reason, closedById: ADMIN_ID });
    await expect(close('2026-11')).rejects.toMatchObject({ code: 'MONTH_NOT_ENDED' });
    await close('2026-09');
    await expect(close('2026-09')).rejects.toMatchObject({ code: 'NOTHING_TO_CLOSE' });
  });
});
