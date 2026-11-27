import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { ReclassifyStore } from '../application/reclassify';
import type { DisciplineInUse, Reclassification } from '../domain/reclassify';

@Injectable()
export class PrismaReclassifyStore implements ReclassifyStore {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  /** Served by the (project_id, log_type, discipline) index. */
  async disciplinesInUse(): Promise<DisciplineInUse[]> {
    const groups = await this.tx.current().submittalRow.groupBy({
      by: ['projectId', 'logType', 'discipline'],
      orderBy: [{ projectId: 'asc' }, { logType: 'asc' }, { discipline: 'asc' }],
    });
    return groups.map((g) => ({ projectId: g.projectId, logType: g.logType, discipline: g.discipline }));
  }

  /** Rows with the same discipline and warnings are written together; nothing but those two columns changes. */
  async writeClassifications(changes: readonly Reclassification[]): Promise<void> {
    const groups = new Map<string, { change: Reclassification; ids: string[] }>();
    for (const change of changes) {
      const key = JSON.stringify([change.discipline, change.warnings]);
      const group = groups.get(key) ?? { change, ids: [] };
      group.ids.push(change.id);
      groups.set(key, group);
    }
    for (const { change, ids } of groups.values())
      await this.tx.current().submittalRow.updateMany({
        where: { id: { in: ids } },
        data: { discipline: change.discipline, warnings: [...change.warnings] },
      });
  }
}
