import type { SubcontractorMerge } from '@innovo/contracts';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { NewSubcontractorMerge, SubcontractorMergeRepository } from '../application/ports';

const WITH_AUTHOR = { author: { select: { id: true, name: true } } } satisfies Prisma.SubcontractorAliasInclude;
type AliasRow = Prisma.SubcontractorAliasGetPayload<{ include: typeof WITH_AUTHOR }>;

const toMerge = (r: AliasRow): SubcontractorMerge => ({
  id: r.id,
  from: { key: r.fromKey, name: r.fromName },
  into: { key: r.toKey, name: r.toName },
  reason: r.reason,
  mergedBy: { id: r.author.id, name: r.author.name },
  mergedAt: r.createdAt.toISOString(),
});

@Injectable()
export class PrismaSubcontractorMergeRepository implements SubcontractorMergeRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async list(): Promise<readonly SubcontractorMerge[]> {
    const rows = await this.db.subcontractorAlias.findMany({
      include: WITH_AUTHOR,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toMerge);
  }

  /** The lock the table's trigger takes too (migration 20261216100000), held until the transaction ends. */
  async listForChange(): Promise<readonly SubcontractorMerge[]> {
    await this.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('subcontractor_aliases', 0))`;
    return this.list();
  }

  async create({ mergedById, ...merge }: NewSubcontractorMerge): Promise<SubcontractorMerge> {
    return toMerge(await this.db.subcontractorAlias.create({ data: { ...merge, createdBy: mergedById }, include: WITH_AUTHOR }));
  }

  async remove(mergeId: string): Promise<void> {
    await this.db.subcontractorAlias.deleteMany({ where: { id: mergeId } });
  }
}
