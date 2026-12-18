import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaProjectFigures } from './prisma-project-figures';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const P3 = '33333333-3333-4333-8333-333333333333';

function setup(rows: readonly { projectId: string; status: string }[]) {
  const query = vi.fn((sql: TemplateStringsArray, ...values: unknown[]) => Promise.resolve(sql.length > values.length ? rows : []));
  const runner = { current: () => ({ $queryRaw: query }) } as unknown as TransactionRunner;
  return { query, figures: new PrismaProjectFigures(runner) };
}

describe('PrismaProjectFigures.syncStatusOf', () => {
  it('lets the database pick the newest run of each log, and sums them up per project', async () => {
    const { query, figures } = setup([
      { projectId: P1, status: 'SUCCEEDED' },
      { projectId: P1, status: 'REJECTED' },
      { projectId: P2, status: 'SUCCEEDED_WITH_WARNINGS' },
    ]);
    expect(await figures.syncStatusOf([P1, P2, P3, 'not-a-uuid'])).toEqual(new Map([[P1, 'FAILED'], [P2, 'WARNINGS'], [P3, 'NEVER_SYNCED']]));
    expect(query).toHaveBeenCalledTimes(1);
    const asked = query.mock.calls[0];
    expect(asked?.[0].join('?')).toMatch(/DISTINCT ON \(project_id, log_type, source\)[\s\S]*ORDER BY project_id, log_type, source, started_at DESC, id DESC/);
    expect(asked?.slice(1)).toEqual([[P1, P2, P3], ['DRY_RUN', 'DISCARDED', 'RUNNING']]);
  });

  it('asks nothing for no projects', async () => {
    const { query, figures } = setup([]);
    expect(await figures.syncStatusOf([])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
  });
});
