import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { reviewKeyOf, type ReviewDecision } from '@innovo/importer';
import { TransactionRunner, type Prisma } from '../../../database';
import type { ReviewCounts, ReviewFilter, ReviewRows, ReviewRowView, StoredDecision } from '../application/review-ports';

const WITH_PROJECT = { project: { select: { code: true, name: true } } } as const;
type Row = Prisma.ReviewRowGetPayload<{ include: typeof WITH_PROJECT }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const onlyUuids = (ids: readonly string[]): string[] => ids.filter((i) => UUID.test(i));

const toView = (r: Row, decidedByName: string | null = null): ReviewRowView => ({
  id: r.id,
  fileId: r.fileId,
  projectId: r.projectId,
  logType: r.logType,
  sheet: r.sheet,
  rowNumber: r.rowNumber,
  ref: r.ref,
  rev: r.rev,
  missing: r.missing,
  decision: r.decision,
  decidedBy: r.decidedBy,
  decidedAt: r.decidedAt?.toISOString() ?? null,
  projectCode: r.project?.code ?? null,
  projectName: r.project?.name ?? null,
  decidedByName,
});

const ORDER = [{ createdAt: 'desc' }, { sheet: 'asc' }, { rowNumber: 'asc' }, { id: 'asc' }] as const;

/** `review_rows` (D33): written with the run (PrismaRunRepository.save); here the reads and the decisions. */
@Injectable()
export class PrismaReviewRows implements ReviewRows {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async decisionsFor(projectId: string, logType: LogType): Promise<Map<string, StoredDecision>> {
    const rows = await this.tx.current().reviewRow.findMany({
      where: { projectId, logType, decision: { not: 'PENDING' } },
      orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
    });
    const out = new Map<string, StoredDecision>();
    // Oldest first: the newest decision of the same Ref + Rev + values wins.
    for (const r of rows) out.set(reviewKeyOf(r.ref, r.rev, r.payloadHash), { decision: r.decision, decidedBy: r.decidedBy, decidedAt: r.decidedAt });
    return out;
  }

  async listForFile(fileId: string, decision?: readonly ReviewDecision[]): Promise<ReviewRowView[]> {
    const rows = await this.tx.current().reviewRow.findMany({
      include: WITH_PROJECT,
      where: { fileId, ...(decision === undefined ? {} : { decision: { in: [...decision] } }) },
      orderBy: [{ sheet: 'asc' }, { rowNumber: 'asc' }, { id: 'asc' }],
    });
    return this.named(rows);
  }

  async find(fileId: string, ids: readonly string[] | null): Promise<ReviewRowView[]> {
    const rows = await this.tx.current().reviewRow.findMany({
      include: WITH_PROJECT,
      where: { fileId, ...(ids === null ? {} : { id: { in: onlyUuids(ids) } }) },
      orderBy: [{ sheet: 'asc' }, { rowNumber: 'asc' }, { id: 'asc' }],
    });
    return this.named(rows);
  }

  async search(filter: ReviewFilter, decision: readonly ReviewDecision[] | undefined, window: { skip: number; take: number }) {
    if ((filter.fileId !== undefined && !UUID.test(filter.fileId)) || (filter.projectId !== undefined && !UUID.test(filter.projectId))) return { items: [], total: 0 };
    const where: Prisma.ReviewRowWhereInput = {
      ...(filter.projectId === undefined ? {} : { projectId: filter.projectId }),
      ...(filter.fileId === undefined ? {} : { fileId: filter.fileId }),
      ...(filter.logType === undefined ? {} : { logType: filter.logType }),
      ...(decision === undefined || decision.length === 0 ? {} : { decision: { in: [...decision] } }),
    };
    const db = this.tx.current();
    const [rows, total] = await Promise.all([
      db.reviewRow.findMany({ include: WITH_PROJECT, where, orderBy: [...ORDER], skip: window.skip, take: window.take }),
      db.reviewRow.count({ where }),
    ]);
    return { items: await this.named(rows), total };
  }

  async countsFor(filter: ReviewFilter): Promise<ReviewCounts> {
    if ((filter.fileId !== undefined && !UUID.test(filter.fileId)) || (filter.projectId !== undefined && !UUID.test(filter.projectId))) return { pending: 0, accepted: 0, rejected: 0 };
    const groups = await this.tx.current().reviewRow.groupBy({
      by: ['decision'],
      _count: { _all: true },
      where: {
        ...(filter.projectId === undefined ? {} : { projectId: filter.projectId }),
        ...(filter.fileId === undefined ? {} : { fileId: filter.fileId }),
        ...(filter.logType === undefined ? {} : { logType: filter.logType }),
      },
    });
    const n = (d: ReviewDecision): number => groups.find((g) => g.decision === d)?._count._all ?? 0;
    return { pending: n('PENDING'), accepted: n('ACCEPTED'), rejected: n('REJECTED') };
  }

  async groupByFile(ids: readonly string[]): Promise<Map<string, string[]>> {
    const rows = await this.tx.current().reviewRow.findMany({ where: { id: { in: onlyUuids(ids) } }, select: { id: true, fileId: true } });
    const out = new Map<string, string[]>();
    for (const r of rows) out.set(r.fileId, [...(out.get(r.fileId) ?? []), r.id]);
    return out;
  }

  private async named(rows: Row[]): Promise<ReviewRowView[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.decidedBy === null ? [] : [r.decidedBy])))];
    const users = ids.length === 0 ? [] : await this.tx.current().user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => toView(r, r.decidedBy === null ? null : (names.get(r.decidedBy) ?? null)));
  }

  async decide(input: { fileId: string; ids: readonly string[]; decision: ReviewDecision; by: string | null; at: Date }): Promise<number> {
    const result = await this.tx.current().reviewRow.updateMany({
      where: { fileId: input.fileId, id: { in: [...input.ids] } },
      data: { decision: input.decision, decidedBy: input.by, decidedAt: input.at },
    });
    return result.count;
  }

  async countsByFile(fileIds: readonly string[] | null): Promise<Map<string, ReviewCounts>> {
    const groups = await this.tx.current().reviewRow.groupBy({
      by: ['fileId', 'decision'],
      _count: { _all: true },
      ...(fileIds === null ? {} : { where: { fileId: { in: [...fileIds] } } }),
    });
    const out = new Map<string, ReviewCounts>();
    for (const g of groups) {
      const now = out.get(g.fileId) ?? { pending: 0, accepted: 0, rejected: 0 };
      const n = g._count._all;
      out.set(g.fileId, {
        pending: now.pending + (g.decision === 'PENDING' ? n : 0),
        accepted: now.accepted + (g.decision === 'ACCEPTED' ? n : 0),
        rejected: now.rejected + (g.decision === 'REJECTED' ? n : 0),
      });
    }
    return out;
  }
}
