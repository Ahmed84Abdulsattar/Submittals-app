import type { FieldValue, LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, isUuid, refreshLogKpis, setSubmittalRowOverrides } from '../../../database';
import type { LoadScope, ReadModelUpdate, RowOverrides, RowRepository } from '../application/ports';
import type { ReadModel, StoredRow } from '../domain/row-model';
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

  async loadByIds(rowIds: readonly string[]): Promise<StoredRow[]> {
    const ids = rowIds.filter(isUuid);
    if (ids.length === 0) return [];
    const rows = await this.tx.current().submittalRow.findMany({
      where: { id: { in: ids } },
      include: WITH_FILE,
      omit: ROW_OMIT,
      orderBy: [...ORDER],
    });
    return rows.map(toStoredRow);
  }

  async findById(projectId: string, rowId: string): Promise<StoredRow | null> {
    if (!isUuid(rowId)) return null;
    const row = await this.tx
      .current()
      .submittalRow.findFirst({ where: { id: rowId, projectId }, include: WITH_FILE, omit: ROW_OMIT });
    return row === null ? null : toStoredRow(row);
  }

  async refreshLogKpis(projectId: string, logType: LogType): Promise<void> {
    await refreshLogKpis(this.tx.current(), { projectId, logType });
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

  async setOverridesMany(rows: readonly RowOverrides[]): Promise<void> {
    await setSubmittalRowOverrides(this.tx.current(), rows.map((r) => ({ id: r.rowId, overrides: r.overrides })));
  }
}
