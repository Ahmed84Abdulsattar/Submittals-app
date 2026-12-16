import { describe, expect, it } from 'vitest';
import { MS, expectProblem, type Clients, type Shared } from './helpers';

/** Issues name the submittals they affect by Ref. (ADR-0017 A2). */
export function describeIssueSubmittals({ admin, viewer }: Clients, shared: Shared): void {
  describe('submittals of an issue (ADR-0017 A2)', () => {
    it('links a submittal, finds the issue from it and takes the link away', async () => {
      const row = (await admin.listSubmittals(shared.projectId, { ...MS, pageSize: 1 })).items[0];
      if (row === undefined) throw new Error('the sample has no submittal');
      const { projectId, logType, submittalRef } = row;
      const link = { projectId, logType, submittalRef };
      const issue = await admin.createIssue({ type: 'CONCERN', title: 'Linked issue', submittals: [{ ...link, submittalRef: submittalRef.toLowerCase() }] });
      expect(issue.submittals).toMatchObject([{ ...link, submittalId: row.id }]);
      expect((await admin.listIssues({ submittalId: row.id })).items.map((i) => i.id)).toEqual([issue.id]);
      expect((await admin.updateIssue(issue.id, { title: 'Still linked' })).submittals).toHaveLength(1);
      await expectProblem(admin.updateIssue(issue.id, { submittals: [{ ...link, submittalRef: 'not in the log' }] }), 400, 'VALIDATION_FAILED');
      expect((await admin.updateIssue(issue.id, { submittals: [] })).submittals).toEqual([]);
      expect((await admin.listIssues({ submittalId: row.id })).total).toBe(0);
    });

    it('answers no issue for a submittal that does not exist', async () => {
      expect((await viewer.listIssues({ submittalId: 'nope' })).total).toBe(0);
    });
  });
}
