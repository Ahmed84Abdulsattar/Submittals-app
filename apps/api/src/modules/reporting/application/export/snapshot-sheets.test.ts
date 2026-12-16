import { describe, expect, it } from 'vitest';
import { createWorld, msSampleRows, must, projectOf } from '../reporting.fixture';
import { summaryLines } from './snapshot-sheets';

describe('the summary of a closed month', () => {
  it('names the business day it was closed, not the day in UTC', async () => {
    const world = createWorld('2026-10-19');
    world.add(projectOf('i128'), msSampleRows());
    await world.close.execute({ projectId: 'i128', month: '2026-09', closedById: 'user-admin' });
    await world.exporter.execute({ projectId: 'i128', month: '2026-09', format: 'pdf', logType: 'MS' });
    const { snapshot } = must(world.printed[0]);
    // Frozen at 00:20 in Dubai: still the evening before in UTC.
    const lines = summaryLines({ ...snapshot, trigger: 'BASELINE', closedAt: '2026-10-05T20:20:00.000Z' }, '2026-10-06');
    expect(lines[1]).toContain('Closed 2026-10-06 by');
    expect(lines[2]).toBe('Reconstructed at go-live from the log as it was on 2026-10-06.');
  });
});
