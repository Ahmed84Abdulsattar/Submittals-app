import type { CreateLesson, Lesson, UpdateLesson } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from './lesson-use-cases';
import type { LessonAuditEntry, LessonQuery, LessonRepository } from './ports';

class Memory implements LessonRepository {
  items: Lesson[] = [];
  lastQuery: LessonQuery | undefined;

  list(query: LessonQuery, w: { skip: number; take: number }) {
    this.lastQuery = query;
    return Promise.resolve({ items: this.items.slice(w.skip, w.skip + w.take), total: this.items.length });
  }

  find(id: string) {
    return Promise.resolve(this.items.find((l) => l.id === id) ?? null);
  }

  create(input: CreateLesson, authorId: string): Promise<Lesson> {
    const lesson: Lesson = {
      ...input,
      id: `l${this.items.length + 1}`,
      author: { id: authorId, name: 'Admin' },
      createdAt: '2026-10-19T08:00:00.000Z',
      updatedAt: '2026-10-19T08:00:00.000Z',
    };
    this.items.push(lesson);
    return Promise.resolve(lesson);
  }

  update(id: string, patch: UpdateLesson): Promise<Lesson | null> {
    const at = this.items.findIndex((l) => l.id === id);
    const current = this.items[at];
    if (current === undefined) return Promise.resolve(null);
    const next = { ...current, ...patch };
    this.items[at] = next;
    return Promise.resolve(next);
  }

  remove(id: string) {
    const before = this.items.length;
    this.items = this.items.filter((l) => l.id !== id);
    return Promise.resolve(this.items.length < before);
  }
}

class MemoryAudit {
  readonly entries: LessonAuditEntry[] = [];
  record(entry: LessonAuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

const directly = { run: <T>(work: () => Promise<T>) => work() };
const useCases = (repo: Memory, audit = new MemoryAudit()) => ({
  add: new AddLesson(repo, audit, directly),
  change: new ChangeLesson(repo, audit, directly),
  remove: new DeleteLesson(repo, audit, directly),
  audit,
});

const input: CreateLesson = { title: 'Crane', date: '2026-10-01', description: 'd', recommendation: 'r' };

describe('lesson use cases (company-wide, D46)', () => {
  it('creates with the session user as author, reads, changes and deletes', async () => {
    const repo = new Memory();
    const { add, change, remove } = useCases(repo);
    const made = await add.execute(input, 'u1');
    expect(made.author.id).toBe('u1');
    expect(await new GetLesson(repo).execute(made.id)).toEqual(made);
    expect(await change.execute(made.id, { title: 'New' }, 'u2')).toMatchObject({
      title: 'New',
      author: { id: 'u1' },
    });
    await remove.execute(made.id, 'u2');
    await expect(new GetLesson(repo).execute(made.id)).rejects.toMatchObject({ code: 'LESSON_NOT_FOUND' });
  });

  it('answers not found for a missing lesson on change and delete', async () => {
    const repo = new Memory();
    const { change, remove, audit } = useCases(repo);
    await expect(change.execute('nope', { title: 'x' }, 'u1')).rejects.toMatchObject({
      code: 'LESSON_NOT_FOUND',
    });
    await expect(remove.execute('nope', 'u1')).rejects.toMatchObject({ code: 'LESSON_NOT_FOUND' });
    expect(audit.entries).toEqual([]);
  });

  it('audits create, edit (changed fields only, old and new) and delete with the acting admin (L5)', async () => {
    const repo = new Memory();
    const { add, change, remove, audit } = useCases(repo);
    const made = await add.execute(input, 'u1');
    await change.execute(made.id, { title: 'New', date: '2026-10-02' }, 'u2');
    await remove.execute(made.id, 'u3');
    const text = { title: 'Crane', date: '2026-10-01', description: 'd', recommendation: 'r' };
    expect(audit.entries).toEqual([
      { actorId: 'u1', action: 'lesson.created', lessonId: made.id, before: null, after: text },
      { actorId: 'u2', action: 'lesson.updated', lessonId: made.id, before: { title: 'Crane', date: '2026-10-01' }, after: { title: 'New', date: '2026-10-02' } },
      { actorId: 'u3', action: 'lesson.deleted', lessonId: made.id, before: { ...text, title: 'New', date: '2026-10-02' }, after: null },
    ]);
  });

  it('lists every lesson with the filters passed through and paging defaults', async () => {
    const repo = new Memory();
    const { add } = useCases(repo);
    await add.execute(input, 'u1');
    await add.execute(input, 'u2');
    const page = await new ListLessons(repo).execute({ q: 'crane', page: 1 });
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 2, totalPages: 1 });
    expect(repo.lastQuery).toEqual({ q: 'crane' });
  });
});
