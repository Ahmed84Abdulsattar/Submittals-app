import type { CreateIdea, IdeaStatus, UpdateIdea } from '@innovo/contracts';
import type {
  IdeaAuditEntry,
  IdeaAuditTrail,
  IdeaCommentRecord,
  IdeaCommentRepository,
  IdeaQuery,
  IdeaRecord,
  IdeaRepository,
  IdeaUnitOfWork,
} from './ports';

const AT = '2026-12-15T08:00:00.000Z';
type Stored = Omit<IdeaRecord, 'voteCount' | 'commentCount' | 'votedByMe'>;

/** In-memory ideas, votes and comments for the use-case tests. */
export class MemoryIdeas implements IdeaRepository {
  ideas: Stored[] = [];
  votes = new Set<string>();
  comments: IdeaCommentRecord[] = [];
  lastQuery: IdeaQuery | undefined;

  private view(idea: Stored, viewerId: string): IdeaRecord {
    const votes = [...this.votes].filter((v) => v.startsWith(`${idea.id}:`));
    return {
      ...idea,
      voteCount: votes.length,
      commentCount: this.comments.filter((c) => c.ideaId === idea.id).length,
      votedByMe: votes.includes(`${idea.id}:${viewerId}`),
    };
  }

  private change(ideaId: string, patch: Partial<Stored>): Promise<void> {
    this.ideas = this.ideas.map((i) => (i.id === ideaId ? { ...i, ...patch } : i));
    return Promise.resolve();
  }

  list(query: IdeaQuery, viewerId: string, w: { skip: number; take: number }) {
    this.lastQuery = query;
    const items = this.ideas.slice(w.skip, w.skip + w.take).map((i) => this.view(i, viewerId));
    return Promise.resolve({ items, total: this.ideas.length });
  }

  find(ideaId: string, viewerId: string): Promise<IdeaRecord | null> {
    const found = this.ideas.find((i) => i.id === ideaId);
    return Promise.resolve(found === undefined ? null : this.view(found, viewerId));
  }

  findForChange = (ideaId: string, viewerId: string) => this.find(ideaId, viewerId);

  create(input: CreateIdea, authorId: string): Promise<string> {
    const id = `i${this.ideas.length + 1}`;
    const { title, description, category = null } = input;
    const author = { id: authorId, name: authorId };
    this.ideas.push({ id, title, description, category, status: 'NEW', statusNote: null, author, createdAt: AT, updatedAt: AT });
    return Promise.resolve(id);
  }

  updateText = (ideaId: string, patch: UpdateIdea) => this.change(ideaId, patch as Partial<Stored>);

  setStatus = (ideaId: string, status: IdeaStatus, statusNote: string | null) => this.change(ideaId, { status, statusNote });

  remove(ideaId: string): Promise<void> {
    this.ideas = this.ideas.filter((i) => i.id !== ideaId);
    return Promise.resolve();
  }

  addVote(ideaId: string, userId: string): Promise<void> {
    this.votes.add(`${ideaId}:${userId}`);
    return Promise.resolve();
  }

  removeVote(ideaId: string, userId: string): Promise<void> {
    this.votes.delete(`${ideaId}:${userId}`);
    return Promise.resolve();
  }
}

/** The comments of `MemoryIdeas`, so the comment count of an idea follows. */
export class MemoryIdeaComments implements IdeaCommentRepository {
  constructor(private readonly store: MemoryIdeas) {}

  listOf(ideaId: string) {
    return Promise.resolve(this.store.comments.filter((c) => c.ideaId === ideaId));
  }

  find(ideaId: string, commentId: string) {
    return Promise.resolve(this.store.comments.find((c) => c.id === commentId && c.ideaId === ideaId) ?? null);
  }

  create(ideaId: string, text: string, authorId: string): Promise<IdeaCommentRecord> {
    const comment = { id: `c${this.store.comments.length + 1}`, ideaId, text, author: { id: authorId, name: authorId }, createdAt: AT };
    this.store.comments.push(comment);
    return Promise.resolve(comment);
  }

  remove(commentId: string): Promise<boolean> {
    const before = this.store.comments.length;
    this.store.comments = this.store.comments.filter((c) => c.id !== commentId);
    return Promise.resolve(this.store.comments.length < before);
  }
}

export class MemoryIdeaAudit implements IdeaAuditTrail {
  readonly entries: IdeaAuditEntry[] = [];

  record(entry: IdeaAuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

export const directly: IdeaUnitOfWork = { run: (work) => work() };
