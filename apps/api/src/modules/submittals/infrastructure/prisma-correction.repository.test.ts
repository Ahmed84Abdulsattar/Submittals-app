import { describe, expect, it } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { PrismaCorrectionRepository } from './prisma-correction.repository';

/**
 * D68: the corrections' rows are read in a second statement only when there are corrections; an empty result
 * never sends `submittal_rows WHERE id IN (NULL)` (a 160 ms parallel seq scan inside every re-import commit).
 */

const P1 = '11111111-1111-4111-8111-111111111111';
const ROW = '22222222-2222-4222-8222-222222222222';

function correctionRow(id: string, submittalId = ROW) {
  return {
    id, projectId: P1, submittalId, field: 'remarks', excelValue: 'old', correctedValue: 'new', reason: 'A reason long enough.',
    status: 'ACTIVE', resolution: null, conflictExcelValue: null, resolutionReason: null, resolvedAt: null, resolvedBy: null,
    createdBy: 'user-1', createdAt: new Date('2026-10-19T08:00:00Z'), updatedAt: new Date('2026-10-19T08:00:00Z'),
  };
}

function repository(corrections: ReturnType<typeof correctionRow>[]) {
  const reads: string[] = [];
  const db = {
    correction: { findMany: () => (reads.push('corrections'), Promise.resolve(corrections)) },
    submittalRow: {
      findMany: (args: { where: { id: { in: string[] } } }) => {
        reads.push(`rows:${args.where.id.in.join(',')}`);
        return Promise.resolve([{ id: ROW, rowKey: 'SD|UNIFIED|SD-011|0', logType: 'SD', submittalRef: 'SD-011', rev: 0 }]);
      },
    },
    user: { findMany: () => Promise.resolve([{ id: 'user-1', name: 'Tess Manager' }]) },
  };
  const runner = { current: () => db } as unknown as TransactionRunner;
  return { reads, repo: new PrismaCorrectionRepository(runner) };
}

describe('PrismaCorrectionRepository reads', () => {
  it('no corrections: one statement, no read of submittal_rows', async () => {
    const { reads, repo } = repository([]);
    expect(await repo.inEffect(P1)).toEqual([]);
    expect((await repo.allOfProjects([P1])).get(P1) ?? []).toEqual([]);
    expect(await repo.inEffectForRow(ROW)).toEqual([]);
    expect(reads).toEqual(['corrections', 'corrections', 'corrections']);
  });

  it('with corrections: the rows of the distinct submittals in one read, joined back in order', async () => {
    const { reads, repo } = repository([correctionRow('c1'), correctionRow('c2')]);
    const records = await repo.inEffect(P1);
    expect(reads).toEqual(['corrections', `rows:${ROW}`]);
    expect(records.map((r) => [r.correction.id, r.correction.rowKey, r.identity])).toEqual([
      ['c1', 'SD|UNIFIED|SD-011|0', { logType: 'SD', submittalRef: 'SD-011', rev: 0 }],
      ['c2', 'SD|UNIFIED|SD-011|0', { logType: 'SD', submittalRef: 'SD-011', rev: 0 }],
    ]);
    expect(records[0]?.createdBy).toEqual({ id: 'user-1', name: 'Tess Manager' });
  });
});
