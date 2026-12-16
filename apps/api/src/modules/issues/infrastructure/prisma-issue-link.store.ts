import { submittalKeyOf, type SubmittalRefOf } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type { IssueLinkStore } from '../application/ports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Links of issues to submittals; row-level security leaves out those of projects the user is not a member of. */
@Injectable()
export class PrismaIssueLinkStore implements IssueLinkStore {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async of(issueIds: readonly string[]): Promise<ReadonlyMap<string, readonly SubmittalRefOf[]>> {
    const links = new Map<string, SubmittalRefOf[]>();
    const ids = issueIds.filter((id) => UUID.test(id));
    if (ids.length === 0) return links;
    const rows = await this.tx.current().issueSubmittal.findMany({
      where: { issueId: { in: ids } },
      orderBy: [{ createdAt: 'asc' }, { submittalRef: 'asc' }],
    });
    for (const { issueId, projectId, logType, submittalRef } of rows)
      links.set(issueId, [...(links.get(issueId) ?? []), { projectId, logType, submittalRef }]);
    return links;
  }

  async replace(issueId: string, refs: readonly SubmittalRefOf[]): Promise<void> {
    const before = (await this.of([issueId])).get(issueId) ?? [];
    const keep = new Set(refs.map(submittalKeyOf));
    const had = new Set(before.map(submittalKeyOf));
    const gone = before.filter((ref) => !keep.has(submittalKeyOf(ref)));
    const added = refs.filter((ref) => !had.has(submittalKeyOf(ref)));
    const table = this.tx.current().issueSubmittal;
    if (gone.length > 0) await table.deleteMany({ where: { issueId, OR: gone.map((ref) => ({ ...ref })) } });
    if (added.length > 0) await table.createMany({ data: added.map((ref) => ({ ...ref, issueId })), skipDuplicates: true });
  }

  async issuesOf(ref: SubmittalRefOf): Promise<readonly string[]> {
    const { projectId, logType, submittalRef } = ref;
    const rows = await this.tx.current().issueSubmittal.findMany({
      where: { projectId, logType, submittalRef: { equals: submittalRef, mode: 'insensitive' } },
    });
    // A case-insensitive match is an ILIKE, where "_" in a reference stands for any character.
    return rows.filter((row) => submittalKeyOf(row) === submittalKeyOf(ref)).map((r) => r.issueId);
  }
}
