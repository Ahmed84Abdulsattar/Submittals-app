import type { Issue, IssueSubmittal, IssueSubmittalRef } from '@innovo/contracts';
import { submittalKeyOf, titleOfRow } from '@innovo/domain';
import { canSee } from '../auth';
import type { HandlerContext } from '../context';
import { MockProblem } from '../problem';
import type { StoredRow, StoredUser } from '../stored';

const refOf = ({ projectId, data }: StoredRow): IssueSubmittalRef => ({ projectId, logType: data.logType, submittalRef: data.submittalRef });

/** Live rows before retired history, then the newest revision: the first of each Ref. is the one to open. */
const firstToOpen = (a: StoredRow, b: StoredRow) => Number(a.data.retired) - Number(b.data.retired) || b.data.rev - a.data.rev;

async function openProjects(ctx: HandlerContext, user: StoredUser): Promise<Set<string>> {
  return new Set((await ctx.db.projects()).filter((p) => canSee(user, p)).map((p) => p.id));
}

/** Every submittal of these projects that the user can open, by its key. */
async function submittalsIn(ctx: HandlerContext, projectIds: ReadonlySet<string>): Promise<Map<string, IssueSubmittal>> {
  const rows = (await Promise.all([...projectIds].map((id) => ctx.db.all(id, 'rows')))).flat();
  const found = new Map<string, IssueSubmittal>();
  for (const row of rows.filter((r) => r.removedAt === null).sort(firstToOpen)) {
    const key = submittalKeyOf(refOf(row));
    if (!found.has(key)) found.set(key, { ...refOf(row), submittalId: row.id, title: titleOfRow(row.data) });
  }
  return found;
}

/** As the API: each issue with the submittals of the projects the user can open, as they are in the logs now. */
export async function withSubmittals(ctx: HandlerContext, user: StoredUser, issues: readonly Issue[]): Promise<Issue[]> {
  const open = await openProjects(ctx, user);
  const named = issues.flatMap((i) => i.submittals).filter((s) => open.has(s.projectId));
  const found = await submittalsIn(ctx, new Set(named.map((s) => s.projectId)));
  return issues.map((issue) => ({
    ...issue,
    submittals: issue.submittals
      .filter((s) => open.has(s.projectId))
      .map((s) => found.get(submittalKeyOf(s)) ?? { ...s, submittalId: null, title: null }),
  }));
}

/** The issues that affect the submittal of a row, whichever of its revisions is named. */
export async function issuesOfSubmittal(ctx: HandlerContext, user: StoredUser, issues: readonly Issue[], submittalId: string): Promise<Issue[]> {
  const rows = (await Promise.all([...(await openProjects(ctx, user))].map((id) => ctx.db.all(id, 'rows')))).flat();
  const row = rows.find((r) => r.id === submittalId);
  if (row === undefined) return [];
  const key = submittalKeyOf(refOf(row));
  return issues.filter((i) => i.submittals.some((s) => submittalKeyOf(s) === key));
}

/** The links to store: those asked for, checked like the API, and those to projects the writer does not see. */
export async function checkedSubmittals(ctx: HandlerContext, user: StoredUser, asked: readonly IssueSubmittalRef[], already: readonly IssueSubmittal[] = []): Promise<IssueSubmittal[]> {
  const open = await openProjects(ctx, user);
  const visible = already.filter((s) => open.has(s.projectId));
  const known = new Map([...(await submittalsIn(ctx, new Set(asked.map((s) => s.projectId).filter((id) => open.has(id))))), ...visible.map((s) => [submittalKeyOf(s), s] as const)]);
  const wanted = [...new Set(asked.map(submittalKeyOf))].map((key) => {
    const submittal = known.get(key);
    if (submittal === undefined) throw new MockProblem('VALIDATION_FAILED', 'Choose only submittals of projects that you can open.');
    return submittal;
  });
  return [...already.filter((s) => !open.has(s.projectId)), ...wanted];
}
