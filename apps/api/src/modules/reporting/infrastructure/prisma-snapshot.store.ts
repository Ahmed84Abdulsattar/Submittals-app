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
import { Prisma, TransactionRunner, onlyUuids, type DbClient } from '../../../database';
import { dateColumnOf, dayOfDateColumn } from '../../../platform/clock';
import { plainJson } from '../../../platform/json';
import type {
  RowWindow,
  SnapshotKey,
  SnapshotStore,
  SnapshotWrite,
  StoredSnapshot,
  StoredVersion,
} from '../application/ports';

const SourceFilesSchema = MonthEndSnapshotSchema.shape.sourceFiles;

type SnapshotRecord = Prisma.MonthSnapshotGetPayload<Record<string, never>>;

/** Without the figures: they are large JSON columns a list of versions never shows. */
const VERSION_COLUMNS = {
  projectId: true, logType: true, month: true, version: true, trigger: true, reason: true, closedAt: true, closedBy: true,
} as const;

const toVersion = (r: Pick<SnapshotRecord, keyof typeof VERSION_COLUMNS>): StoredVersion => ({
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
    reportDate: dayOfDateColumn(r.reportDate),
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
        reportDate: dateColumnOf(s.reportDate),
        rejectionTarget: s.rejectionTarget,
        reviewDaysRev0: s.reviewDaysRev0,
        reviewDaysResubmission: s.reviewDaysResubmission,
        kpis: plainJson(s.kpis),
        subcontractors: plainJson(s.subcontractors),
        monthlyProgress: plainJson(s.monthlyProgress),
        sourceFiles: plainJson(s.sourceFiles),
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
        data: plainJson(row),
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
      select: VERSION_COLUMNS,
      orderBy: [{ month: 'asc' }, { logType: 'asc' }, { version: 'asc' }],
    });
    return found.map(toVersion);
  }

  /** Two reads whatever the number of projects: the version numbers (small), then the newest snapshot of each. */
  async newestOfMonth(projectIds: readonly string[], logType: LogType, month: string): Promise<readonly StoredSnapshot[]> {
    const ids = onlyUuids(projectIds);
    if (ids.length === 0) return [];
    const versions = await this.db.monthSnapshot.findMany({
      where: { projectId: { in: ids }, logType, month },
      select: { id: true, projectId: true, version: true },
    });
    const newest = new Map<string, { readonly id: string; readonly version: number }>();
    for (const v of versions) if ((newest.get(v.projectId)?.version ?? -1) < v.version) newest.set(v.projectId, v);
    if (newest.size === 0) return [];
    const found = await this.db.monthSnapshot.findMany({ where: { id: { in: [...newest.values()].map((v) => v.id) } } });
    return found.map(toSnapshot);
  }

  async versionsOfMonth(projectIds: readonly string[], month: string): Promise<readonly StoredVersion[]> {
    const ids = onlyUuids(projectIds);
    if (ids.length === 0) return [];
    const found = await this.db.monthSnapshot.findMany({ where: { projectId: { in: ids }, month }, select: VERSION_COLUMNS });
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
