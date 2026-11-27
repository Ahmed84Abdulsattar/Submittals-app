import type { Issue, IssueListQuery, IssueUpdate } from '@innovo/contracts';
import type { IssueStatus } from '@innovo/domain';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { IssueRepository, NewIssueFields } from '../application/ports';

type IssueRecord = Prisma.IssueGetPayload<Record<string, never>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDate = (d: Date | null): string | null => (d === null ? null : d.toISOString().slice(0, 10));
const toDate = (value: string | null): Date | null =>
  value === null ? null : new Date(`${value}T00:00:00Z`);

const toIssue = (r: IssueRecord): Issue => ({
  id: r.id,
  type: r.type,
  title: r.title,
  buildingCodes: r.buildingCodes,
  status: r.status,
  issuedAt: isoDate(r.issuedAt),
  actionBy: r.actionBy,
  targetDate: isoDate(r.targetDate),
  suggestion: r.suggestion,
  letterReference: r.letterReference,
  eiNo: r.eiNo,
  risk: r.risk,
  affectedActivities: r.affectedActivities,
  originator: r.originator,
});

/** Company-wide (D46): the hidden project link of older issues is never a filter. */
function filterOf(q: IssueListQuery): Prisma.IssueWhereInput {
  const text = q.q?.trim();
  return {
    ...(q.type?.length ? { type: { in: q.type } } : {}),
    ...(q.status?.length ? { status: { in: q.status } } : {}),
    ...(q.building?.length ? { buildingCodes: { hasSome: q.building } } : {}),
    ...(text ? { title: { contains: text, mode: 'insensitive' } } : {}),
  };
}

/** Empty values go last whichever the direction; the id keeps pages stable. */
function orderOf(sort: IssueListQuery['sort']): Prisma.IssueOrderByWithRelationInput[] {
  const field = sort?.field ?? 'title';
  const direction = sort?.direction ?? 'asc';
  const first: Prisma.IssueOrderByWithRelationInput =
    field === 'title' || field === 'status'
      ? { [field]: direction }
      : { [field]: { sort: direction, nulls: 'last' } };
  return [first, { id: 'asc' }];
}

/** Dates arrive as `YYYY-MM-DD` text; only the fields present in the input are written. */
function dataOf(input: NewIssueFields | IssueUpdate): Prisma.IssueUncheckedUpdateManyInput {
  const { issuedAt, targetDate, ...rest } = input;
  return {
    ...rest,
    ...(issuedAt === undefined ? {} : { issuedAt: toDate(issuedAt) }),
    ...(targetDate === undefined ? {} : { targetDate: toDate(targetDate) }),
  };
}

@Injectable()
export class PrismaIssueRepository implements IssueRepository {
  constructor(private readonly tx: TransactionRunner) {}

  private get db(): DbClient {
    return this.tx.current();
  }

  async list(query: IssueListQuery, window: { skip: number; take: number }) {
    const where = filterOf(query);
    const [total, rows] = await Promise.all([
      this.db.issue.count({ where }),
      this.db.issue.findMany({ where, orderBy: orderOf(query.sort), skip: window.skip, take: window.take }),
    ]);
    return { items: rows.map(toIssue), total };
  }

  /** Stored without a project (project_id NULL, ADR-0017 B1). */
  async create(input: NewIssueFields, status: IssueStatus, createdBy: string): Promise<Issue> {
    const data = { ...dataOf(input), status, createdBy } as Prisma.IssueUncheckedCreateInput;
    return toIssue(await this.db.issue.create({ data }));
  }

  /**
   * The hidden project link is never written (the contract has no project field). With `whileStatus` the write is a
   * conditional update, so a concurrent status change is never overwritten.
   */
  async update(issueId: string, patch: IssueUpdate, whileStatus?: IssueStatus): Promise<Issue | null> {
    if (!UUID.test(issueId)) return null;
    const where = { id: issueId, ...(whileStatus === undefined ? {} : { status: whileStatus }) };
    const { count } = await this.db.issue.updateMany({ where, data: dataOf(patch) });
    if (count === 0) return null;
    return toIssue(await this.db.issue.findUniqueOrThrow({ where: { id: issueId } }));
  }

  async statusOf(issueId: string): Promise<IssueStatus | null> {
    if (!UUID.test(issueId)) return null;
    const row = await this.db.issue.findUnique({ where: { id: issueId }, select: { status: true } });
    return row?.status ?? null;
  }
}
