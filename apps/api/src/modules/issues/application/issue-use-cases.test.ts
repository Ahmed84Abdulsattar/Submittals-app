import type { IssueStatus } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { CreateIssue, ListIssues, UpdateIssue } from './issue-use-cases';
import { IssueSubmittals } from './issue-submittals';
import { MemoryIssueLinks, MemoryIssues, MemorySubmittals } from './issues.fakes.fixture';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';

const TRANSITION_REFUSED = {
  code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
  message: 'An issue can only be closed when open or reopened, and reopened when closed.',
};

/** Issues are company-wide (D46): their audit entries name no project. */
const entry = (id: string) => ({ entityType: 'issue', entityId: id, projectId: null });

function setup() {
  const repo = new MemoryIssues();
  const audit = new RecordingAuditTrail();
  const submittals = new MemorySubmittals();
  const links = new IssueSubmittals(new MemoryIssueLinks(), submittals);
  const list = new ListIssues(repo, links);
  const create = new CreateIssue(repo, links, new ImmediateUnitOfWork());
  const update = new UpdateIssue(repo, audit, new ImmediateUnitOfWork(), links);
  const newIssue = async (): Promise<string> => (await create.execute({ type: 'CONCERN', title: 'Crane clash' }, 'u1')).id;
  return { repo, audit, submittals, list, create, update, newIssue };
}

describe('issue use cases (company-wide, D46)', () => {
  it('creates an issue OPEN with the other sheet fields empty and lists it in a page envelope', async () => {
    const { list, create } = setup();
    const created = await create.execute({ type: 'CONCERN', title: 'Crane clash' }, 'u1');
    expect(created).toMatchObject({ type: 'CONCERN', status: 'OPEN', buildingCodes: [], risk: null });
    expect((await create.execute({ type: 'IMPACT', title: 'Delay', status: 'OPEN' }, 'u1')).status).toBe('OPEN');
    const page = await list.execute({ page: 1, pageSize: 10 });
    expect(page).toMatchObject({ page: 1, pageSize: 10, total: 2, totalPages: 1 });
  });

  it.each<IssueStatus>(['CLOSED', 'REOPENED'])('refuses to create an issue %s (a new issue is OPEN, D57)', async (status) => {
    const { repo, create } = setup();
    await expect(create.execute({ type: 'CONCERN', title: 't', status }, 'u1')).rejects.toMatchObject(TRANSITION_REFUSED);
    expect(repo.items).toHaveLength(0);
  });

  it('names only projects the writer can open; projects already named by others stay allowed', async () => {
    const { repo, create, update } = setup();
    const { id } = await create.execute({ type: 'CONCERN', title: 't', projectIds: ['p1', 'p2'] }, 'u1');
    repo.visibleProjects = ['p2', 'p3'];
    const refused = { code: 'ISSUE_PROJECTS_UNKNOWN' };
    await expect(create.execute({ type: 'CONCERN', title: 't', projectIds: ['p1'] }, 'u2')).rejects.toMatchObject(refused);
    await expect(update.execute(id, { projectIds: ['p1', 'p4'] }, 'u2')).rejects.toMatchObject(refused);
    expect((await update.execute(id, { projectIds: ['p1', 'p3'] }, 'u2')).projectIds).toEqual(['p1', 'p3']);
    await expect(update.execute('nope', { projectIds: [] }, 'u2')).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' });
  });

  it('applies the default and the maximum page size', async () => {
    const { list } = setup();
    expect(await list.execute({})).toMatchObject({ pageSize: 50, totalPages: 0 });
    expect((await list.execute({ pageSize: 200 })).pageSize).toBe(200);
  });

  it('changes only the fields sent and answers ISSUE_NOT_FOUND for an unknown issue', async () => {
    const { create, update } = setup();
    const { id } = await create.execute({ type: 'IMPACT', title: 'Delay', risk: 'High' }, 'u1');
    expect(await update.execute(id, { title: 'Rain delay' }, 'u2')).toMatchObject({ title: 'Rain delay', risk: 'High', status: 'OPEN' });
    for (const patch of [{ status: 'CLOSED' as const }, { title: 'x' }])
      await expect(update.execute('nope', patch, 'u2')).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' });
  });
});

describe('the submittals an issue affects (ADR-0017 A2)', () => {
  const MS1 = { projectId: 'p1', logType: 'MS' as const, submittalRef: 'MS-001' };
  const refused = { code: 'ISSUE_SUBMITTALS_UNKNOWN' };

  it('keeps each submittal once, spelled as in the log, with its title and latest revision', async () => {
    const { submittals, create, list } = setup();
    submittals.rows.push({ ...MS1, submittalId: 's2', title: 'Concrete' });
    const { id } = await create.execute({ type: 'CONCERN', title: 't', submittals: [{ ...MS1, submittalRef: 'ms-001' }, MS1] }, 'u1');
    await create.execute({ type: 'CONCERN', title: 'other' }, 'u1');
    const found = await list.execute({ submittalId: 's2' });
    expect(found.items).toMatchObject([{ id, submittals: [{ ...MS1, submittalId: 's2', title: 'Concrete' }] }]);
    expect((await list.execute({ submittalId: 'unknown' })).total).toBe(0);
  });

  it('refuses a submittal the writer cannot open, and writes nothing', async () => {
    const { repo, create, update, newIssue } = setup();
    await expect(create.execute({ type: 'CONCERN', title: 't', submittals: [MS1] }, 'u1')).rejects.toMatchObject(refused);
    expect(repo.items).toHaveLength(0);
    await expect(update.execute(await newIssue(), { title: 'x', submittals: [MS1] }, 'u1')).rejects.toMatchObject(refused);
    expect(repo.items[0]?.title).toBe('Crane clash');
  });

  it('keeps a link whose submittal left the log, without anything to open, until it is taken away', async () => {
    const { submittals, create, update } = setup();
    submittals.rows.push({ ...MS1, submittalId: 's2', title: 'Concrete' });
    const { id } = await create.execute({ type: 'CONCERN', title: 't', submittals: [MS1] }, 'u1');
    submittals.rows.length = 0;
    const kept = await update.execute(id, { submittals: [MS1] }, 'u1');
    expect(kept.submittals).toEqual([{ ...MS1, submittalId: null, title: null }]);
    expect((await update.execute(id, { title: 'y' }, 'u1')).submittals).toHaveLength(1);
    expect((await update.execute(id, { submittals: [] }, 'u1')).submittals).toEqual([]);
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
      { actorId: 'u2', action: 'issue.closed', ...entry(id), before: { status: 'OPEN' }, after: { status: 'CLOSED' } },
      { actorId: 'u3', action: 'issue.reopened', ...entry(id), before: { status: 'CLOSED' }, after: { status: 'REOPENED' } },
      { actorId: 'u2', action: 'issue.closed', ...entry(id), before: { status: 'REOPENED' }, after: { status: 'CLOSED' } },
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
