import type { Issue, IssueListQuery, IssueUpdate } from '@innovo/contracts';
import type { IssueStatus } from '@innovo/domain';
import type {
  IssueAuditEntry,
  IssueAuditTrail,
  IssueRepository,
  IssueUnitOfWork,
  NewIssueFields,
} from './ports';

const NULLS = {
  issuedAt: null,
  actionBy: null,
  targetDate: null,
  suggestion: null,
  letterReference: null,
  eiNo: null,
  risk: null,
  affectedActivities: null,
  originator: null,
} as const;

/** In-memory issues: status filter and paging windows applied the way the Prisma adapter applies them. */
export class MemoryIssues implements IssueRepository {
  readonly items: Issue[] = [];
  /** Set to simulate a concurrent status change between the read and the conditional write. */
  statusChangedMeanwhile: IssueStatus | null = null;

  list(query: IssueListQuery, window: { skip: number; take: number }) {
    const matching = this.items.filter((i) => !query.status?.length || query.status.includes(i.status));
    return Promise.resolve({ items: matching.slice(window.skip, window.skip + window.take), total: matching.length });
  }

  create(input: NewIssueFields, status: IssueStatus): Promise<Issue> {
    const issue: Issue = { ...NULLS, buildingCodes: [], ...input, status, id: `i${this.items.length + 1}` };
    this.items.push(issue);
    return Promise.resolve(issue);
  }

  update(issueId: string, patch: IssueUpdate, whileStatus?: IssueStatus): Promise<Issue | null> {
    const at = this.items.findIndex((i) => i.id === issueId);
    const found = this.items[at];
    if (found === undefined) return Promise.resolve(null);
    if (this.statusChangedMeanwhile !== null) found.status = this.statusChangedMeanwhile;
    if (whileStatus !== undefined && found.status !== whileStatus) return Promise.resolve(null);
    const next = { ...found, ...patch };
    this.items[at] = next;
    return Promise.resolve(next);
  }

  statusOf(issueId: string): Promise<IssueStatus | null> {
    return Promise.resolve(this.items.find((i) => i.id === issueId)?.status ?? null);
  }
}

export class MemoryIssueAudit implements IssueAuditTrail {
  readonly entries: IssueAuditEntry[] = [];

  record(entry: IssueAuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

/** No transaction in memory: the work simply runs. */
export const directUnitOfWork: IssueUnitOfWork = { run: (work) => work() };
