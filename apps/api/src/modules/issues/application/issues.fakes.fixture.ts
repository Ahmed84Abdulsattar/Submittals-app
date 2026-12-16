import type { IssueListQuery, IssueType } from '@innovo/contracts';
import { submittalKeyOf, type IssueStatus, type SubmittalRefOf } from '@innovo/domain';
import { SubmittalLookup, type FoundSubmittal } from '../../submittals';
import type {
  IssueAuditEntry,
  IssueAuditTrail,
  IssueFieldsPatch,
  IssueLinkStore,
  IssueRepository,
  IssueUnitOfWork,
  NewIssueFields,
  StoredIssue,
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
  category: null,
  resolution: null,
  actionsTaken: null,
} as const;

/** In-memory issues: status filter and paging windows applied the way the Prisma adapter applies them. */
export class MemoryIssues implements IssueRepository {
  readonly items: StoredIssue[] = [];
  /** Set to simulate a concurrent status change between the read and the conditional write. */
  statusChangedMeanwhile: IssueStatus | null = null;

  list(query: IssueListQuery, window: { skip: number; take: number }, ids?: readonly string[]) {
    const matching = this.items.filter((i) => (!query.status?.length || query.status.includes(i.status)) && (ids?.includes(i.id) ?? true));
    return Promise.resolve({ items: matching.slice(window.skip, window.skip + window.take), total: matching.length });
  }

  countByCategory(type: IssueType) {
    const ofType = this.items.filter((i) => i.type === type);
    return Promise.resolve(ofType.map(({ category, status }) => ({ category, status, count: 1 })));
  }

  create(input: NewIssueFields, status: IssueStatus): Promise<StoredIssue> {
    const issue: StoredIssue = { ...NULLS, buildingCodes: [], projectIds: [], ...input, status, id: `i${this.items.length + 1}`, createdAt: new Date().toISOString(), closedAt: status === 'CLOSED' ? new Date().toISOString() : null };
    this.items.push(issue);
    return Promise.resolve(issue);
  }

  update(issueId: string, patch: IssueFieldsPatch, whileStatus?: IssueStatus): Promise<StoredIssue | null> {
    const at = this.items.findIndex((i) => i.id === issueId);
    const found = this.items[at];
    if (found === undefined) return Promise.resolve(null);
    if (this.statusChangedMeanwhile !== null) found.status = this.statusChangedMeanwhile;
    if (whileStatus !== undefined && found.status !== whileStatus) return Promise.resolve(null);
    const moved = patch.status !== undefined && patch.status !== found.status;
    const next = { ...found, ...patch, ...(moved ? { closedAt: patch.status === 'CLOSED' ? new Date().toISOString() : null } : {}) };
    this.items[at] = next;
    return Promise.resolve(next);
  }

  /** Projects the writer may see; every id when not set. */
  visibleProjects: readonly string[] | null = null;

  projectsOf(issueId: string): Promise<readonly string[] | null> {
    return Promise.resolve(this.items.find((i) => i.id === issueId)?.projectIds ?? null);
  }

  countVisibleProjects(projectIds: readonly string[]): Promise<number> {
    return Promise.resolve(projectIds.filter((id) => this.visibleProjects?.includes(id) ?? true).length);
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

/** Links kept in memory, all visible. */
export class MemoryIssueLinks implements IssueLinkStore {
  readonly links = new Map<string, readonly SubmittalRefOf[]>();

  of(issueIds: readonly string[]) {
    return Promise.resolve(new Map([...this.links].filter(([id]) => issueIds.includes(id))));
  }

  replace(issueId: string, refs: readonly SubmittalRefOf[]): Promise<void> {
    this.links.set(issueId, refs);
    return Promise.resolve();
  }

  issuesOf(ref: SubmittalRefOf) {
    const same = (r: SubmittalRefOf) => submittalKeyOf(r) === submittalKeyOf(ref);
    return Promise.resolve([...this.links].filter(([, refs]) => refs.some(same)).map(([id]) => id));
  }
}

/** The submittals the user can open. */
export class MemorySubmittals extends SubmittalLookup {
  constructor(readonly rows: FoundSubmittal[] = []) {
    super();
  }

  byRef(refs: readonly SubmittalRefOf[]) {
    const keys = refs.map(submittalKeyOf);
    return Promise.resolve(this.rows.filter((r) => keys.includes(submittalKeyOf(r))));
  }

  refOf(submittalId: string) {
    return Promise.resolve(this.rows.find((r) => r.submittalId === submittalId) ?? null);
  }
}
