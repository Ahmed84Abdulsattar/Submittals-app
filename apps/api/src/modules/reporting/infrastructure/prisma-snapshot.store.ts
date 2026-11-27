import {
  KpiSummarySchema,
  MonthEndSnapshotSchema,
  MonthlyProgressSchema,
  SubcontractorKpisSchema,
  SubmittalSchema,
  type LogType,
  type Submittal,
} from '@innovo/contracts';
import { MonthAlreadyClosedError } from '@innovo/domain';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type {
  RowWindow,
  SnapshotKey,
  SnapshotStore,
  SnapshotWrite,
  StoredSnapshot,
  StoredVersion,
} from '../application/ports';

const toJson = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
const SourceFilesSchema = MonthEndSnapshotSchema.shape.sourceFiles;

type SnapshotRecord = Prisma.MonthSnapshotGetPayload<Record<string, never>>;

const toVersion = (r: SnapshotRecord): StoredVersion => ({
  projectId: r.projectId,
  logType: r.logType,
  month: r.month,
  version: r.version,
  trigger: r.trigger,
  reason: r.reason,
  closedAt: r.closedAt.toISOString(),
  closedById: r.closedBy,
});

function toSnapshot(r: SnapshotRecord): StoredSnapshot {
  return {
    ...toVersion(r),
    reportDate: isoDate(r.reportDate),
    rejectionTarget: r.rejectionTarget.toNumber(),
    reviewDaysRev0: r.reviewDaysRev0,
    reviewDaysResubmission: r.reviewDaysResubmission,
    kpis: KpiSummarySchema.parse(r.kpis),
    subcontractors: z.array(SubcontractorKpisSchema).parse(r.subcontractors),
    monthlyProgress: MonthlyProgressSchema.parse(r.monthlyProgress),
    sourceFiles: SourceFilesSchema.parse(r.sourceFiles),
  };
}

/**
 * Frozen months in PostgreSQL (append-only: the migration's triggers refuse UPDATE and DELETE on both tables).
 * A version is saved with its rows in one transaction; the unique (project, log type, month, version) key makes two
 * admins closing the same month at once end as MonthAlreadyClosedError for the second.
 */
@Injectable()
export class PrismaSnapshotStore implements SnapshotStore {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async saveAll(writes: readonly SnapshotWrite[]): Promise<void> {
    try {
      await this.tx.run(async (db) => {
        for (const write of writes) await this.saveOne(db, write);
      });
    } catch (error) {
      const first = writes[0]?.snapshot;
      if (first !== undefined && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new MonthAlreadyClosedError(first.month);
      throw error;
    }
  }

  private async saveOne(db: DbClient, { snapshot: s, rows }: SnapshotWrite): Promise<void> {
    const created = await db.monthSnapshot.create({
      data: {
        projectId: s.projectId,
        logType: s.logType,
        month: s.month,
        version: s.version,
        trigger: s.trigger,
        reason: s.reason,
        closedAt: new Date(s.closedAt),
        closedBy: s.closedById,
        reportDate: new Date(`${s.reportDate}T00:00:00Z`),
        rejectionTarget: s.rejectionTarget,
        reviewDaysRev0: s.reviewDaysRev0,
        reviewDaysResubmission: s.reviewDaysResubmission,
        kpis: toJson(s.kpis),
        subcontractors: toJson(s.subcontractors),
        monthlyProgress: toJson(s.monthlyProgress),
        sourceFiles: toJson(s.sourceFiles),
      },
      select: { id: true },
    });
    await db.monthSnapshotRow.createMany({
      data: rows.map((row, seq) => ({
        snapshotId: created.id,
        submittalId: row.id,
        seq,
        submittalRef: row.submittalRef,
        rev: row.rev,
        status: row.status,
        discipline: row.discipline,
        subcontractor: row.subcontractor,
        data: toJson(row),
      })),
    });
  }

  async find(key: SnapshotKey): Promise<StoredSnapshot | null> {
    const found = await this.db.monthSnapshot.findFirst({
      where: { projectId: key.projectId, logType: key.logType, month: key.month, version: key.version },
      orderBy: { version: 'desc' },
    });
    return found === null ? null : toSnapshot(found);
  }

  async versions(
    projectId: string,
    filter: { month?: string; logType?: LogType },
  ): Promise<readonly StoredVersion[]> {
    const found = await this.db.monthSnapshot.findMany({
      where: { projectId, month: filter.month, logType: filter.logType },
      orderBy: [{ month: 'asc' }, { logType: 'asc' }, { version: 'asc' }],
    });
    return found.map(toVersion);
  }

  async rows(
    key: SnapshotKey,
    window: RowWindow,
  ): Promise<{ readonly items: readonly Submittal[]; readonly total: number } | null> {
    const snapshot = await this.db.monthSnapshot.findFirst({
      where: { projectId: key.projectId, logType: key.logType, month: key.month, version: key.version },
      orderBy: { version: 'desc' },
      select: { id: true },
    });
    if (snapshot === null) return null;
    const [total, rows] = await Promise.all([
      this.db.monthSnapshotRow.count({ where: { snapshotId: snapshot.id } }),
      this.db.monthSnapshotRow.findMany({
        where: { snapshotId: snapshot.id },
        orderBy: { seq: 'asc' },
        skip: window.skip,
        take: window.take,
        select: { data: true },
      }),
    ]);
    return { items: rows.map((r) => SubmittalSchema.parse(r.data)), total };
  }
}
