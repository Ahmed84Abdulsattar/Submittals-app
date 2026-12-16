import type { Issue, IssueSubmittal } from '@innovo/contracts';
import { submittalKeyOf, type SubmittalRefOf } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalLookup } from '../../submittals';
import { UnknownIssueSubmittalsError } from '../domain/errors';
import { ISSUE_LINK_STORE, type IssueLinkStore, type StoredIssue } from './ports';

/** The submittals issues affect (ADR-0017 A2): read with the issues, checked before they are written. */
@Injectable()
export class IssueSubmittals {
  constructor(
    @Inject(ISSUE_LINK_STORE) private readonly links: IssueLinkStore,
    @Inject(SubmittalLookup) private readonly submittals: SubmittalLookup,
  ) {}

  /** Each issue with its submittals as they are in the logs now. */
  async attach(issues: readonly StoredIssue[]): Promise<Issue[]> {
    const links = await this.links.of(issues.map((i) => i.id));
    const found = new Map((await this.submittals.byRef([...links.values()].flat())).map((s) => [submittalKeyOf(s), s]));
    const shown = (ref: SubmittalRefOf): IssueSubmittal => {
      const submittal = found.get(submittalKeyOf(ref));
      return { ...ref, submittalId: submittal?.submittalId ?? null, title: submittal?.title ?? null };
    };
    return issues.map((issue) => ({ ...issue, submittals: (links.get(issue.id) ?? []).map(shown) }));
  }

  /** The issues that affect the submittal of a row; none when the row is not there or not open to the user. */
  async issuesOf(submittalId: string): Promise<readonly string[]> {
    const ref = await this.submittals.refOf(submittalId);
    return ref === null ? [] : this.links.issuesOf(ref);
  }

  /** The asked links once each, spelled as in the log. One that is not there already must be a submittal the user can open. */
  async checked(asked: readonly SubmittalRefOf[], issueId?: string): Promise<readonly SubmittalRefOf[]> {
    const already = issueId === undefined ? [] : ((await this.links.of([issueId])).get(issueId) ?? []);
    const known = new Map(already.map((ref) => [submittalKeyOf(ref), ref]));
    const wanted = new Map(asked.map((ref) => [submittalKeyOf(ref), ref]));
    const added = [...wanted].filter(([key]) => !known.has(key)).map(([, ref]) => ref);
    for (const { projectId, logType, submittalRef } of await this.submittals.byRef(added))
      known.set(submittalKeyOf({ projectId, logType, submittalRef }), { projectId, logType, submittalRef });
    return [...wanted.keys()].map((key) => {
      const ref = known.get(key);
      if (ref === undefined) throw new UnknownIssueSubmittalsError();
      return ref;
    });
  }

  save(issueId: string, refs: readonly SubmittalRefOf[]): Promise<void> {
    return this.links.replace(issueId, refs);
  }
}
