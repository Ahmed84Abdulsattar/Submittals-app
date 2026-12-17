import { Inject, Injectable } from '@nestjs/common';
import type { LatestFile, LogType } from '@innovo/domain';
import { Prisma, TransactionRunner } from '../../../database';
import type { ChangeBatch, StoredChange, SubmittalChangeStore } from '../application/submittal-history';

const INSERT_CHUNK = 1000;

const json = (value: string | number | null) => value ?? Prisma.DbNull;
const scalar = (value: unknown): string | number | null =>
  typeof value === 'string' || typeof value === 'number' ? value : null;

const toChange = (r: Prisma.SubmittalChangeGetPayload<object>): StoredChange => ({
  id: r.id,
  submittalId: r.submittalId,
  field: r.field,
  oldValue: scalar(r.oldValue),
  newValue: scalar(r.newValue),
  changedAt: r.changedAt.toISOString(),
  fileName: r.fileName,
});

@Injectable()
export class PrismaSubmittalChangeStore implements SubmittalChangeStore {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async record({ projectId, sourceFileId, syncRunId, at, changes }: ChangeBatch): Promise<void> {
    if (changes.length === 0) return;
    const db = this.tx.current();
    const { fileName } = await db.sourceFile.findUniqueOrThrow({ where: { id: sourceFileId }, select: { fileName: true } });
    const common = { projectId, fileName, syncRunId, changedAt: at };
    for (let from = 0; from < changes.length; from += INSERT_CHUNK)
      await db.submittalChange.createMany({
        data: changes.slice(from, from + INSERT_CHUNK).map((c) => ({
          ...common,
          submittalId: c.submittalId,
          field: c.field,
          oldValue: json(c.oldValue),
          newValue: json(c.newValue),
        })),
      });
  }

  async listOf(submittalIds: readonly string[], take: number): Promise<StoredChange[]> {
    const rows = await this.tx.current().submittalChange.findMany({
      where: { submittalId: { in: [...submittalIds] } },
      orderBy: [{ changedAt: 'desc' }, { submittalId: 'asc' }, { field: 'asc' }],
      take,
    });
    return rows.map(toChange);
  }

  async listSince(projectId: string, logType: LogType, since: string): Promise<StoredChange[]> {
    const rows = await this.tx.current().submittalChange.findMany({
      where: { projectId, changedAt: { gte: new Date(since) }, submittal: { logType } },
      orderBy: { changedAt: 'asc' },
    });
    return rows.map(toChange);
  }

  async listSinceOf(projectIds: readonly string[], logType: LogType, since: string): Promise<Map<string, StoredChange[]>> {
    const rows = await this.tx.current().submittalChange.findMany({
      where: { projectId: { in: [...projectIds] }, changedAt: { gte: new Date(since) }, submittal: { logType } },
      orderBy: { changedAt: 'asc' },
    });
    const byProject = new Map<string, StoredChange[]>();
    for (const row of rows) {
      const list = byProject.get(row.projectId);
      if (list === undefined) byProject.set(row.projectId, [toChange(row)]);
      else list.push(toChange(row));
    }
    return byProject;
  }

  async newest(projectId: string, logType: LogType): Promise<LatestFile | null> {
    const row = await this.tx.current().submittalChange.findFirst({
      where: { projectId, submittal: { logType } },
      orderBy: { changedAt: 'desc' },
      select: { changedAt: true, fileName: true },
    });
    return row === null ? null : { name: row.fileName, readAt: row.changedAt.toISOString() };
  }
}
