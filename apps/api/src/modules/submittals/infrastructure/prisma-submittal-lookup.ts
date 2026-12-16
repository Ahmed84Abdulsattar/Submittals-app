import { submittalKeyOf, titleOfRow, type SubmittalRefOf } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import { SubmittalLookup, type FoundSubmittal } from '../application/submittal-lookup';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDENTITY = { projectId: true, logType: true, submittalRef: true } as const;

@Injectable()
export class PrismaSubmittalLookup extends SubmittalLookup {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {
    super();
  }

  async byRef(refs: readonly SubmittalRefOf[]): Promise<readonly FoundSubmittal[]> {
    const wanted = refs.filter((r) => UUID.test(r.projectId));
    if (wanted.length === 0) return [];
    const keys = new Set(wanted.map(submittalKeyOf));
    const rows = await this.tx.current().submittalRow.findMany({
      where: {
        removedAt: null,
        projectId: { in: [...new Set(wanted.map((r) => r.projectId))] },
        OR: [...new Set(wanted.map((r) => r.submittalRef))].map((ref) => ({ submittalRef: { equals: ref, mode: 'insensitive' as const } })),
      },
      select: { ...IDENTITY, id: true, title: true, materialDescription: true, drawingTitle: true, materialItem: true },
      // Live rows before retired history, then the newest revision: the first of each Ref. is the one to open.
      orderBy: [{ retiredAt: { sort: 'asc', nulls: 'first' } }, { rev: 'desc' }, { id: 'asc' }],
    });
    const found = new Map<string, FoundSubmittal>();
    for (const row of rows) {
      const { id, projectId, logType, submittalRef } = row;
      const ref = { projectId, logType, submittalRef };
      const key = submittalKeyOf(ref);
      if (!keys.has(key) || found.has(key)) continue;
      found.set(key, { ...ref, submittalId: id, title: titleOfRow(row) });
    }
    return [...found.values()];
  }

  refOf(submittalId: string): Promise<SubmittalRefOf | null> {
    if (!UUID.test(submittalId)) return Promise.resolve(null);
    return this.tx.current().submittalRow.findUnique({ where: { id: submittalId }, select: IDENTITY });
  }
}
