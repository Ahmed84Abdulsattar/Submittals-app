import {
  IssueSchema,
  IssueStatusSchema,
  LessonSchema,
  SubcontractorMergeSchema,
  type Issue,
  type Lesson,
  type SubcontractorMerge,
} from '@innovo/contracts';
import { z } from 'zod';
import { notFound } from './problem';
import type { Store } from './store';
import {
  COLLECTIONS,
  StoredProjectSchema,
  StoredUserSchema,
  type CollectionName,
  type Row,
  type StoredProject,
  type StoredUser,
} from './stored';
import { StoredIdeaCommentSchema, StoredIdeaSchema, type StoredIdea, type StoredIdeaComment } from './stored-idea';

/**
 * Bump when a stored shape changes incompatibly: the old keys are then simply never read again.
 * v3 = the unified-template model (rows with row keys, sync runs, corrections, month-end snapshots).
 * v4 = local user accounts with password hashes (ADR-0013).
 * v6 = company-wide issues and lessons learned (D46) and the 9 disciplines with their variants (D48).
 */
export const STORAGE_VERSION = 'v6';
const PROJECTS_KEY = `${STORAGE_VERSION}:projects`;
const SEEDED_KEY = `${STORAGE_VERSION}:seeded`;
const USERS_KEY = `${STORAGE_VERSION}:users`;
const ATTEMPTS_KEY = `${STORAGE_VERSION}:attempts`;
const SESSION_KEY = `${STORAGE_VERSION}:session`;
const CONFIG_KEY = `${STORAGE_VERSION}:config`;
const ISSUES_KEY = `${STORAGE_VERSION}:issues`;
const LESSONS_KEY = `${STORAGE_VERSION}:lessons`;
const IDEAS_KEY = `${STORAGE_VERSION}:ideas`;
const IDEA_COMMENTS_KEY = `${STORAGE_VERSION}:idea-comments`;
const SUBCONTRACTOR_MERGES_KEY = `${STORAGE_VERSION}:subcontractor-merges`;

/** Closed-looking free text of issues stored before D57 (same list as the database migration). */
const CLOSED_WORDS = ['closed', 'done', 'resolved', 'complete', 'completed', 'cancelled'];
const REOPENED_WORDS = ['reopened', 're-opened'];

/** Issue status stored before D57 was free text: read it as CLOSED / REOPENED / OPEN, like the database migration. */
function legacyIssueStatus(value: unknown): unknown {
  if (typeof value !== 'string' || IssueStatusSchema.safeParse(value).success) return value;
  const word = value.replace(/\s+/g, '').toLowerCase();
  if (CLOSED_WORDS.includes(word)) return 'CLOSED';
  return REOPENED_WORDS.includes(word) ? 'REOPENED' : 'OPEN';
}

const StoredIssueSchema = z.preprocess(
  (raw) =>
    typeof raw === 'object' && raw !== null && 'status' in raw
      ? { submittals: [], ...raw, status: legacyIssueStatus(raw.status) }
      : raw,
  IssueSchema,
);

/**
 * Lessons stored before the management review (ADR-0022) were all published: read them as approved by their author,
 * like the database migration. Stored with the proposed change whoever may read it; the routes shape the answers.
 */
const StoredLessonSchema = z.preprocess((raw) => {
  if (typeof raw !== 'object' || raw === null || 'status' in raw) return raw;
  const old = raw as Partial<Lesson>;
  const reviewed = { submittedAt: old.createdAt, reviewedBy: old.author, reviewedAt: old.updatedAt };
  return { ...raw, ...reviewed, status: 'APPROVED', reviewNote: null, changePending: false, pendingChange: null };
}, LessonSchema);

const AttemptSchema = z.object({
  failed: z.number().int().min(0),
  lockedUntil: z.string().nullable(),
});
export type Attempt = z.infer<typeof AttemptSchema>;

const collectionKey = (projectId: string, name: CollectionName): string =>
  `${STORAGE_VERSION}:${projectId}:${name}`;
const blobKey = (key: string): string => `${STORAGE_VERSION}:blob:${key}`;

/**
 * Repositories over the Store (IndexedDB in the browser). Nothing is cached in memory: every read goes to
 * the store, so several browser tabs (each with its own MockDb) always see each other's writes and never
 * write back a stale copy. Rows are validated one by one with the stored schemas (data written by an older
 * app version may no longer match): valid rows are kept, the others are dropped and counted in `dropped`.
 */
export class MockDb {
  /** Stored rows that failed validation and were left out, per `${projectId}:${collection}`. */
  readonly dropped = new Map<string, number>();
  /** Writes of this tab run one after the other so read-modify-write cycles cannot interleave. */
  private writes: Promise<unknown> = Promise.resolve();

  constructor(private readonly store: Store) {}

  /** Proves the browser storage is reachable (the health check). */
  async ping(): Promise<void> {
    await this.store.get(PROJECTS_KEY);
  }

  async isSeeded(): Promise<boolean> {
    return (await this.store.get(SEEDED_KEY)) === true;
  }

  markSeeded(): Promise<void> {
    return this.store.set(SEEDED_KEY, true);
  }

  async projects(): Promise<StoredProject[]> {
    const parsed = z.array(StoredProjectSchema).safeParse(await this.store.get(PROJECTS_KEY));
    return parsed.success ? parsed.data : [];
  }

  async project(projectId: string): Promise<StoredProject> {
    const found = (await this.projects()).find((p) => p.id === projectId);
    if (!found) throw notFound(`Project "${projectId}"`);
    return found;
  }

  saveProjects(projects: StoredProject[]): Promise<void> {
    return this.enqueue(() => this.store.set(PROJECTS_KEY, projects));
  }

  /** Inserts or replaces one project. */
  async saveProject(project: StoredProject): Promise<void> {
    const others = (await this.projects()).filter((p) => p.id !== project.id);
    await this.saveProjects([...others, project]);
  }

  async users(): Promise<StoredUser[]> {
    const parsed = z.array(StoredUserSchema).safeParse(await this.store.get(USERS_KEY));
    return parsed.success ? parsed.data : [];
  }

  saveUsers(users: StoredUser[]): Promise<void> {
    return this.enqueue(() => this.store.set(USERS_KEY, users));
  }

  /** Failed sign-in attempts per e-mail address (sign-in.ts). */
  async attempts(): Promise<Record<string, Attempt>> {
    const parsed = z
      .record(z.string(), AttemptSchema)
      .safeParse(await this.store.get(ATTEMPTS_KEY));
    return parsed.success ? parsed.data : {};
  }

  saveAttempts(attempts: Record<string, Attempt>): Promise<void> {
    return this.enqueue(() => this.store.set(ATTEMPTS_KEY, attempts));
  }

  /** Id of the user the session acts as (or the logged-out marker); null before anybody logged in or out. */
  async sessionUserId(): Promise<string | null> {
    const raw = await this.store.get(SESSION_KEY);
    return typeof raw === 'string' ? raw : null;
  }

  setSessionUser(userId: string): Promise<void> {
    return this.enqueue(() => this.store.set(SESSION_KEY, userId));
  }

  /** The kill-switch value set at runtime through /dev/config; null = use the environment default. */
  async configOverride(): Promise<boolean | null> {
    const raw = await this.store.get(CONFIG_KEY);
    return typeof raw === 'boolean' ? raw : null;
  }

  setConfigOverride(allowLogEdits: boolean): Promise<void> {
    return this.enqueue(() => this.store.set(CONFIG_KEY, allowLogEdits));
  }

  async all<N extends CollectionName>(projectId: string, name: N): Promise<Row<N>[]> {
    const schema = COLLECTIONS[name] as unknown as z.ZodType<Row<N>>;
    return this.validRows(collectionKey(projectId, name), schema, `${projectId}:${name}`);
  }

  save<N extends CollectionName>(projectId: string, name: N, rows: Row<N>[]): Promise<void> {
    return this.enqueue(() => this.store.set(collectionKey(projectId, name), rows));
  }

  /** Company-wide issues (D46): stored under no project, so deleting a project leaves them alone. */
  issues(): Promise<Issue[]> {
    return this.validRows(ISSUES_KEY, StoredIssueSchema, 'issues');
  }

  saveIssues(issues: Issue[]): Promise<void> {
    return this.enqueue(() => this.store.set(ISSUES_KEY, issues));
  }

  /** Company-wide lessons learned (D46), like the issues. */
  lessons(): Promise<Lesson[]> {
    return this.validRows(LESSONS_KEY, StoredLessonSchema, 'lessons');
  }

  saveLessons(lessons: Lesson[]): Promise<void> {
    return this.enqueue(() => this.store.set(LESSONS_KEY, lessons));
  }

  /** The company-wide Ideas board (ADR-0021): ideas with their voters, and the comments of all ideas. */
  ideas(): Promise<StoredIdea[]> {
    return this.validRows(IDEAS_KEY, StoredIdeaSchema, 'ideas');
  }

  saveIdeas(ideas: StoredIdea[]): Promise<void> {
    return this.enqueue(() => this.store.set(IDEAS_KEY, ideas));
  }

  ideaComments(): Promise<StoredIdeaComment[]> {
    return this.validRows(IDEA_COMMENTS_KEY, StoredIdeaCommentSchema, 'ideaComments');
  }

  saveIdeaComments(comments: StoredIdeaComment[]): Promise<void> {
    return this.enqueue(() => this.store.set(IDEA_COMMENTS_KEY, comments));
  }

  /** Subcontractor names merged by hand (ADR-0015 A2), newest first. */
  subcontractorMerges(): Promise<SubcontractorMerge[]> {
    return this.validRows(SUBCONTRACTOR_MERGES_KEY, SubcontractorMergeSchema, 'subcontractorMerges');
  }

  saveSubcontractorMerges(merges: SubcontractorMerge[]): Promise<void> {
    return this.enqueue(() => this.store.set(SUBCONTRACTOR_MERGES_KEY, merges));
  }

  /** Removes a whole collection of a project (project delete). */
  forget(projectId: string, name: CollectionName): Promise<void> {
    return this.enqueue(() => this.store.delete(collectionKey(projectId, name)));
  }

  /** File and attachment bytes, kept next to the records. */
  async blob(key: string): Promise<Uint8Array | null> {
    const raw = await this.store.get(blobKey(key));
    return raw instanceof Uint8Array ? raw : null;
  }

  putBlob(key: string, bytes: Uint8Array): Promise<void> {
    return this.enqueue(() => this.store.set(blobKey(key), bytes));
  }

  deleteBlob(key: string): Promise<void> {
    return this.enqueue(() => this.store.delete(blobKey(key)));
  }

  /** Demo reset: forget everything; the next request seeds the demo data again. */
  reset(): Promise<void> {
    return this.enqueue(() => this.store.clear());
  }

  /** Valid rows under `key`; the invalid ones are left out and counted in `dropped` under `droppedKey`. */
  private async validRows<T>(key: string, schema: z.ZodType<T>, droppedKey: string): Promise<T[]> {
    const stored = await this.store.get(key);
    if (!Array.isArray(stored)) return [];
    const rows: T[] = [];
    let dropped = 0;
    for (const candidate of stored as unknown[]) {
      const parsed = schema.safeParse(candidate);
      if (parsed.success) rows.push(parsed.data);
      else dropped += 1;
    }
    this.dropped.set(droppedKey, dropped);
    return rows;
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.writes.then(task, task);
    this.writes = run.catch(() => undefined);
    return run;
  }
}
