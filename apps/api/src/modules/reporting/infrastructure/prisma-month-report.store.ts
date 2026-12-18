import { MonthCheckSchema, MonthReportIssueSchema, type MonthReportText } from '@innovo/contracts';
import { MonthAlreadyClosedError } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import { dateColumnOf, dayOfDateColumn } from '../../../platform/clock';
import { plainJson } from '../../../platform/json';
import type {
  MonthReportStore,
  OpenDraft,
  ReportDraft,
  ReportingUnitOfWork,
  StoredReportVersion,
} from '../application/month-report.ports';

const textOf = (r: MonthReportText): MonthReportText => ({
  technicalIssues: r.technicalIssues,
  actionsTaken: r.actionsTaken,
  impactNotes: r.impactNotes,
});

@Injectable()
export class PrismaMonthReportStore implements MonthReportStore {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async draft(projectId: string, month: string): Promise<ReportDraft | null> {
    const found = await this.db.monthReport.findUnique({ where: { projectId_month: { projectId, month } } });
    if (found === null) return null;
    return { text: textOf(found), autoFreezeOn: found.autoFreezeOn === null ? null : dayOfDateColumn(found.autoFreezeOn) };
  }

  async saveText(projectId: string, month: string, text: MonthReportText, savedById: string): Promise<void> {
    const data = { ...textOf(text), updatedBy: savedById };
    await this.db.monthReport.upsert({
      where: { projectId_month: { projectId, month } },
      create: { projectId, month, ...data },
      update: data,
    });
  }

  async startDraft(projectId: string, month: string, autoFreezeOn: string): Promise<void> {
    const date = dateColumnOf(autoFreezeOn);
    await this.db.monthReport.createMany({ data: [{ projectId, month, autoFreezeOn: date }], skipDuplicates: true });
    await this.db.monthReport.updateMany({ where: { projectId, month, autoFreezeOn: null }, data: { autoFreezeOn: date } });
  }

  async openDrafts(): Promise<readonly OpenDraft[]> {
    const drafts = await this.db.monthReport.findMany({
      where: { autoFreezeOn: { not: null } },
      select: { projectId: true, month: true, autoFreezeOn: true },
    });
    if (drafts.length === 0) return [];
    const frozen = await this.db.monthReportVersion.findMany({
      where: { month: { in: [...new Set(drafts.map((d) => d.month))] }, version: 1 },
      select: { projectId: true, month: true },
    });
    const done = new Set(frozen.map((v) => `${v.projectId}:${v.month}`));
    return drafts.flatMap(({ projectId, month, autoFreezeOn }) =>
      autoFreezeOn === null || done.has(`${projectId}:${month}`) ? [] : [{ projectId, month, autoFreezeOn: dayOfDateColumn(autoFreezeOn) }],
    );
  }

  async versions(projectId: string, month: string): Promise<readonly StoredReportVersion[]> {
    const found = await this.db.monthReportVersion.findMany({ where: { projectId, month }, orderBy: { version: 'desc' } });
    return found.map((r) => ({
      version: r.version,
      trigger: r.trigger,
      reason: r.reason,
      text: textOf(r),
      issues: z.array(MonthReportIssueSchema).parse(r.issues),
      checklist: z.array(MonthCheckSchema).parse(r.checklist),
      frozenAt: r.frozenAt.toISOString(),
      frozenById: r.frozenBy,
    }));
  }

  async addVersion(projectId: string, month: string, v: StoredReportVersion): Promise<void> {
    try {
      await this.db.monthReportVersion.create({
        data: {
          projectId,
          month,
          version: v.version,
          trigger: v.trigger,
          reason: v.reason,
          ...textOf(v.text),
          issues: plainJson(v.issues),
          checklist: plainJson(v.checklist),
          frozenAt: new Date(v.frozenAt),
          frozenBy: v.frozenById,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new MonthAlreadyClosedError(month);
      throw error;
    }
  }
}

/** A close reads, calculates and stores every log of a project in one transaction. */
const CLOSE_TIMEOUT_MS = 120_000;

@Injectable()
export class PrismaReportingUnitOfWork implements ReportingUnitOfWork {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work());
  }

  runConsistent<T>(work: () => Promise<T>): Promise<T> {
    return this.runner.run(() => work(), { isolationLevel: 'RepeatableRead', timeoutMs: CLOSE_TIMEOUT_MS });
  }
}
