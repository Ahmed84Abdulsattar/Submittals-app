import type { FieldValue, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, refreshKpiViews } from '../../../database';
import type { LoadScope, ReadModelUpdate, RowRepository } from '../application/ports';
import type { RevisionKey } from '../domain/revision-count';
import type { ReadModel, StoredRow } from '../domain/row-model';
import { isUuid } from './uuid';
import { ROW_OMIT, WITH_FILE, toStoredRow } from './row-mapper';

const ORDER = [{ submittalRef: 'asc' }, { rev: 'asc' }, { id: 'asc' }] as const;

/** Which lifecycle states a load covers: live rows always, retired and removed ones on request. */
function lifecycle(scope: LoadScope): Prisma.SubmittalRowWhereInput {
  const states: Prisma.SubmittalRowWhereInput[] = [{ removedAt: null, retiredAt: null }];
  if (scope.retired) states.push({ retiredAt: { not: null } });
  if (scope.removed) states.push({ removedAt: { not: null } });
  return { OR: states };
}

@Injectable()
export class PrismaRowRepository implements RowRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  loadProjectRows(projectId: string, scope: LoadScope): Promise<StoredRow[]> {
    return this.loadProjectsRows([projectId], scope);
  }

  async loadProjectsRows(projectIds: readonly string[], scope: LoadScope): Promise<StoredRow[]> {
    const ids = projectIds.filter(isUuid);
    if (ids.length === 0) return [];
    const rows = await this.tx.current().submittalRow.findMany({
      where: {
        projectId: { in: ids },
        ...(scope.logType === undefined ? {} : { logType: scope.logType }),
        ...lifecycle(scope),
      },
      include: WITH_FILE,
      omit: ROW_OMIT,
      orderBy: [...ORDER],
    });
    return rows.map(toStoredRow);
  }

  async loadRefRows(projectId: string, logType: LogType, submittalRef: string): Promise<StoredRow[]> {
    const rows = await this.tx.current().submittalRow.findMany({
      where: { projectId, logType, submittalRef: { equals: submittalRef, mode: 'insensitive' } },
      include: WITH_FILE,
      omit: ROW_OMIT,
      orderBy: [...ORDER],
    });
    return rows.map(toStoredRow);
  }

  async loadRevisionKeys(projectId: string): Promise<RevisionKey[]> {
    return (await this.loadRevisionKeysOf([projectId])).get(projectId) ?? [];
  }

  async loadRevisionKeysOf(projectIds: readonly string[]): Promise<Map<string, RevisionKey[]>> {
    const ids = projectIds.filter(isUuid);
    const keys = new Map<string, RevisionKey[]>(ids.map((id) => [id, []]));
    if (ids.length === 0) return keys;
    const rows = await this.tx.current().submittalRow.findMany({
      where: { projectId: { in: ids } },
      select: { projectId: true, logType: true, submittalRef: true, removedAt: true },
    });
    for (const r of rows) keys.get(r.projectId)?.push({ logType: r.logType, submittalRef: r.submittalRef, removed: r.removedAt !== null });
    return keys;
  }

  async findById(projectId: string, rowId: string): Promise<StoredRow | null> {
    if (!isUuid(rowId)) return null;
    const row = await this.tx
      .current()
      .submittalRow.findFirst({ where: { id: rowId, projectId }, include: WITH_FILE, omit: ROW_OMIT });
    return row === null ? null : toStoredRow(row);
  }

  async refreshKpiReadModels(): Promise<void> {
    await refreshKpiViews(this.tx.current());
  }

  async updateReadModels(updates: readonly ReadModelUpdate[]): Promise<void> {
    // Rows that get the same computed columns are written together: a few distinct combinations cover a whole project.
    const groups = new Map<string, { model: ReadModel; ids: string[] }>();
    for (const { id, model } of updates) {
      const key = JSON.stringify(model);
      const group = groups.get(key) ?? { model, ids: [] };
      group.ids.push(id);
      groups.set(key, group);
    }
    for (const { model, ids } of groups.values()) {
      await this.tx.current().submittalRow.updateMany({
        where: { id: { in: ids } },
        data: {
          revisionState: model.revisionState,
          status: model.status,
          discipline: model.discipline,
          groupName: model.groupName,
        },
      });
    }
  }

  async setOverrides(rowId: string, overrides: Readonly<Record<string, FieldValue>>): Promise<void> {
    await this.tx.current().submittalRow.update({
      where: { id: rowId },
      data: { overrides: { ...overrides } as Prisma.InputJsonObject },
    });
  }
}
