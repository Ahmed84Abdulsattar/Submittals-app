import type { IssueUpdate } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

const REFUSED = 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED';

/**
 * Issue status (D57): a fixed list OPEN | CLOSED | REOPENED. New issues start OPEN; allowed changes are
 * OPEN -> CLOSED, CLOSED -> REOPENED, REOPENED -> CLOSED; any other change is 422 with a sentence; re-sending the
 * current status is no change.
 */
export function describeIssueStatus(clients: Clients): void {
  const { engineer, viewer } = clients;

  describe('issue status (D57)', () => {
    it('starts open and follows close, reopen, close', async () => {
      const issue = await engineer.createIssue({ type: 'CONCERN', title: 'D57 lifecycle' });
      expect(issue.status).toBe('OPEN');
      // The edit form sends the current status with the other fields: that is no change.
      const renamed = await engineer.updateIssue(issue.id, { status: 'OPEN', title: 'D57 cycle' });
      expect(renamed).toMatchObject({ status: 'OPEN', title: 'D57 cycle' });
      expect((await engineer.updateIssue(issue.id, { status: 'CLOSED' })).status).toBe('CLOSED');
      expect((await engineer.updateIssue(issue.id, { status: 'REOPENED' })).status).toBe(
        'REOPENED',
      );
      expect((await engineer.updateIssue(issue.id, { status: 'CLOSED' })).status).toBe('CLOSED');
    });

    it('refuses any other change with 422 and a sentence, leaving the issue as it was', async () => {
      const issue = await engineer.createIssue({ type: 'IMPACT', title: 'D57 refused' });
      const open = await expectProblem(
        engineer.updateIssue(issue.id, { status: 'REOPENED' }),
        422,
        REFUSED,
        REFUSED,
      );
      expect(open.problem?.detail?.length ?? 0).toBeGreaterThan(10);
      await engineer.updateIssue(issue.id, { status: 'CLOSED' });
      await engineer.updateIssue(issue.id, { status: 'REOPENED' });
      await expectProblem(engineer.updateIssue(issue.id, { status: 'OPEN' }), 422, REFUSED);
      const after = await viewer.listIssues({ q: 'D57 refused' });
      expect(after.items.find((i) => i.id === issue.id)?.status).toBe('REOPENED');
    });

    it('refuses a new issue that does not start open', async () => {
      const closed = { type: 'CONCERN', title: 'D57 born closed', status: 'CLOSED' } as const;
      await expectProblem(engineer.createIssue(closed), 422, REFUSED, REFUSED);
    });

    it('refuses a status outside the list with 400', async () => {
      const issue = await engineer.createIssue({ type: 'CONCERN', title: 'D57 free text' });
      const freeText = { status: 'In progress' } as unknown as IssueUpdate;
      await expectProblem(engineer.updateIssue(issue.id, freeText), 400, 'VALIDATION_FAILED');
    });

    it('filters by status and sorts it in list order (OPEN, CLOSED, REOPENED)', async () => {
      const closed = await engineer.createIssue({ type: 'CONCERN', title: 'D57 filter closed' });
      await engineer.updateIssue(closed.id, { status: 'CLOSED' });
      const open = await engineer.createIssue({ type: 'CONCERN', title: 'D57 filter open' });
      const onlyClosed = await viewer.listIssues({ q: 'D57 filter', status: ['CLOSED'] });
      expect(onlyClosed.items.map((i) => i.id)).toEqual([closed.id]);
      const both = await viewer.listIssues({
        q: 'D57 filter',
        status: ['OPEN', 'CLOSED'],
        sort: { field: 'status', direction: 'asc' },
      });
      expect(both.items.map((i) => i.id)).toEqual([open.id, closed.id]);
    });
  });
}
