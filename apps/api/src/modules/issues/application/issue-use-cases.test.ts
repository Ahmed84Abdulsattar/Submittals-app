import type { IssueStatus } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { CreateIssue, ListIssues, UpdateIssue } from './issue-use-cases';
import { MemoryIssueAudit, MemoryIssues, directUnitOfWork } from './issues.fakes.fixture';

const TRANSITION_REFUSED = {
  code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
  message: 'An issue can only be closed when open or reopened, and reopened when closed.',
};

function setup() {
  const repo = new MemoryIssues();
  const audit = new MemoryIssueAudit();
  const create = new CreateIssue(repo);
  const update = new UpdateIssue(repo, audit, directUnitOfWork);
  const newIssue = async (): Promise<string> => (await create.execute({ type: 'CONCERN', title: 'Crane clash' }, 'u1')).id;
  return { repo, audit, create, update, newIssue };
}

describe('issue use cases (company-wide, D46)', () => {
  it('creates an issue OPEN with the other sheet fields empty and lists it in a page envelope', async () => {
    const { repo, create } = setup();
    const created = await create.execute({ type: 'CONCERN', title: 'Crane clash' }, 'u1');
    expect(created).toMatchObject({ type: 'CONCERN', status: 'OPEN', buildingCodes: [], risk: null });
    expect((await create.execute({ type: 'IMPACT', title: 'Delay', status: 'OPEN' }, 'u1')).status).toBe('OPEN');
    const page = await new ListIssues(repo).execute({ page: 1, pageSize: 10 });
    expect(page).toMatchObject({ page: 1, pageSize: 10, total: 2, totalPages: 1 });
  });

  it.each<IssueStatus>(['CLOSED', 'REOPENED'])('refuses to create an issue %s (a new issue is OPEN, D57)', async (status) => {
    const { repo, create } = setup();
    await expect(create.execute({ type: 'CONCERN', title: 't', status }, 'u1')).rejects.toMatchObject(TRANSITION_REFUSED);
    expect(repo.items).toHaveLength(0);
  });

  it('applies the default and the maximum page size', async () => {
    const { repo } = setup();
    expect(await new ListIssues(repo).execute({})).toMatchObject({ pageSize: 50, totalPages: 0 });
    expect((await new ListIssues(repo).execute({ pageSize: 200 })).pageSize).toBe(200);
  });

  it('changes only the fields sent and answers ISSUE_NOT_FOUND for an unknown issue', async () => {
    const { create, update } = setup();
    const { id } = await create.execute({ type: 'IMPACT', title: 'Delay', risk: 'High' }, 'u1');
    expect(await update.execute(id, { title: 'Rain delay' }, 'u2')).toMatchObject({ title: 'Rain delay', risk: 'High', status: 'OPEN' });
    for (const patch of [{ status: 'CLOSED' as const }, { title: 'x' }])
      await expect(update.execute('nope', patch, 'u2')).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' });
  });
});

describe('issue status changes (D57)', () => {
  it('closes, reopens and closes again, each change audited with who, from and to', async () => {
    const { audit, update, newIssue } = setup();
    const id = await newIssue();
    expect(await update.execute(id, { status: 'CLOSED', risk: 'Low' }, 'u2')).toMatchObject({ status: 'CLOSED', risk: 'Low' });
    expect((await update.execute(id, { status: 'REOPENED' }, 'u3')).status).toBe('REOPENED');
    expect((await update.execute(id, { status: 'CLOSED' }, 'u2')).status).toBe('CLOSED');
    expect(audit.entries).toEqual([
      { actorId: 'u2', action: 'issue.closed', issueId: id, from: 'OPEN', to: 'CLOSED' },
      { actorId: 'u3', action: 'issue.reopened', issueId: id, from: 'CLOSED', to: 'REOPENED' },
      { actorId: 'u2', action: 'issue.closed', issueId: id, from: 'REOPENED', to: 'CLOSED' },
    ]);
  });

  it('treats the current status sent again as no change: the other fields are saved, nothing is audited', async () => {
    const { audit, update, newIssue } = setup();
    const id = await newIssue();
    expect(await update.execute(id, { status: 'OPEN', title: 'Crane clash B2' }, 'u2')).toMatchObject({ status: 'OPEN', title: 'Crane clash B2' });
    expect(audit.entries).toEqual([]);
  });

  it.each<[IssueStatus[], IssueStatus]>([
    [[], 'REOPENED'],
    [['CLOSED'], 'OPEN'],
    [['CLOSED', 'REOPENED'], 'OPEN'],
  ])('after %j refuses %s with 422 and changes nothing', async (path, to) => {
    const { repo, audit, update, newIssue } = setup();
    const id = await newIssue();
    for (const status of path) await update.execute(id, { status }, 'u2');
    const before = { ...repo.items[0] };
    await expect(update.execute(id, { status: to, title: 'changed' }, 'u2')).rejects.toMatchObject(TRANSITION_REFUSED);
    expect(repo.items[0]).toEqual(before);
    expect(audit.entries).toHaveLength(path.length);
  });

  it('refuses the change when another user changed the status in between, and audits nothing', async () => {
    const { repo, audit, update, newIssue } = setup();
    const id = await newIssue();
    repo.statusChangedMeanwhile = 'CLOSED';
    await expect(update.execute(id, { status: 'CLOSED' }, 'u2')).rejects.toMatchObject(TRANSITION_REFUSED);
    expect(audit.entries).toEqual([]);
  });
});
