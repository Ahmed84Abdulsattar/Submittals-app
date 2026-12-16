import type { IssueListQuery, IssueType } from '@innovo/contracts';
import type { IssueCategoryCount, IssueStatus } from '@innovo/domain';
import { Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient, type Prisma } from '../../../database';
import type { IssueFieldsPatch, IssueRepository, NewIssueFields, StoredIssue } from '../application/ports';

type IssueRecord = Prisma.IssueGetPayload<Record<string, never>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDate = (d: Date | null): string | null => (d === null ? null : d.toISOString().slice(0, 10));
const toDate = (value: string | null): Date | null =>
  value === null ? null : new Date(`${value}T00:00:00Z`);

export const toIssue = (r: IssueRecord): StoredIssue => ({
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
  projectIds: r.projectIds,
  category: r.category,
  resolution: r.resolution,
  actionsTaken: r.actionsTaken,
  createdAt: r.createdAt.toISOString(),
  closedAt: r.closedAt?.toISOString() ?? null,
});

/** A status change (from `from`) moves the closing time: set on closing, cleared on reopening. */
function closedAtOf(to: IssueStatus | undefined, from: IssueStatus | undefined): { closedAt?: Date | null } {
  if (to === undefined || from === undefined || to === from) return {};
  return { closedAt: to === 'CLOSED' ? new Date() : null };
}

/** Company-wide (D46); `project` = issues naming any of those projects (ADR-0017 A1). The legacy project_id is never a filter. */
function filterOf(q: IssueListQuery): Prisma.IssueWhereInput {
  const text = q.q?.trim();
  return {
    ...(q.type?.length ? { type: { in: q.type } } : {}),
    ...(q.status?.length ? { status: { in: q.status } } : {}),
    ...(q.building?.length ? { buildingCodes: { hasSome: q.building } } : {}),
    ...(q.project?.length ? { projectIds: { hasSome: q.project.filter((id) => UUID.test(id)) } } : {}),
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
function dataOf(input: NewIssueFields | IssueFieldsPatch): Prisma.IssueUncheckedUpdateManyInput {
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

  async list(query: IssueListQuery, window: { skip: number; take: number }, ids?: readonly string[]) {
    const where = { ...filterOf(query), ...(ids === undefined ? {} : { id: { in: [...ids] } }) };
    const [total, rows] = await Promise.all([
      this.db.issue.count({ where }),
      this.db.issue.findMany({ where, orderBy: orderOf(query.sort), skip: window.skip, take: window.take }),
    ]);
    return { items: rows.map(toIssue), total };
  }

  async countByCategory(type: IssueType): Promise<IssueCategoryCount[]> {
    const groups = await this.db.issue.groupBy({ by: ['category', 'status'], where: { type }, _count: { _all: true } });
    return groups.map((g) => ({ category: g.category, status: g.status, count: g._count._all }));
  }

  /** The legacy project_id stays NULL (ADR-0017 B1); named projects go to project_ids (A1). */
  async create(input: NewIssueFields, status: IssueStatus, createdBy: string): Promise<StoredIssue> {
    const data = { ...dataOf(input), status, createdBy, ...(status === 'CLOSED' ? { closedAt: new Date() } : {}) } as Prisma.IssueUncheckedCreateInput;
    return toIssue(await this.db.issue.create({ data }));
  }

  /**
   * The legacy project_id is never written. With `whileStatus` the write is a conditional update, so a concurrent status
   * change is never overwritten; a real status change sets or clears the closing time.
   */
  async update(issueId: string, patch: IssueFieldsPatch, whileStatus?: IssueStatus): Promise<StoredIssue | null> {
    if (!UUID.test(issueId)) return null;
    const where = { id: issueId, ...(whileStatus === undefined ? {} : { status: whileStatus }) };
    const { count } = await this.db.issue.updateMany({ where, data: { ...dataOf(patch), ...closedAtOf(patch.status, whileStatus) } });
    if (count === 0) return null;
    return toIssue(await this.db.issue.findUniqueOrThrow({ where: { id: issueId } }));
  }

  async projectsOf(issueId: string): Promise<readonly string[] | null> {
    if (!UUID.test(issueId)) return null;
    return (await this.db.issue.findUnique({ where: { id: issueId }, select: { projectIds: true } }))?.projectIds ?? null;
  }

  /** Row-level security (ADR-0019) hides the projects the signed-in user is not a member of. */
  countVisibleProjects(projectIds: readonly string[]): Promise<number> {
    return this.db.project.count({ where: { id: { in: projectIds.filter((id) => UUID.test(id)) } } });
  }

  async statusOf(issueId: string): Promise<IssueStatus | null> {
    if (!UUID.test(issueId)) return null;
    const row = await this.db.issue.findUnique({ where: { id: issueId }, select: { status: true } });
    return row?.status ?? null;
  }
}
