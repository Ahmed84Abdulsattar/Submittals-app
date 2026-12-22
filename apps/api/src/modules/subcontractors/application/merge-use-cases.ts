import type {
  CreateSubcontractorMerge,
  SubcontractorMerge,
  SubcontractorMergeList,
  UndoSubcontractorMerge,
} from '@innovo/contracts';
import { planSubcontractorMerge, type SubcontractorAlias } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { SubcontractorMergeNotFoundError } from '../domain/errors';
import { SUBCONTRACTOR_MERGES, type SubcontractorMergeRepository } from './ports';

export const aliasOf = (merge: SubcontractorMerge): SubcontractorAlias => ({
  fromKey: merge.from.key,
  toKey: merge.into.key,
  toName: merge.into.name,
});

/** A merge is company-wide: its audit entries name no project. */
const MERGE_ENTRY = { entityType: 'subcontractor_alias', projectId: null } as const;

const auditFields = (merge: SubcontractorMerge) => ({
  fromKey: merge.from.key,
  fromName: merge.from.name,
  toKey: merge.into.key,
  toName: merge.into.name,
});

/** GET /subcontractor-merges. */
@Injectable()
export class ListSubcontractorMerges {
  constructor(@Inject(SUBCONTRACTOR_MERGES) private readonly merges: SubcontractorMergeRepository) {}

  async execute(): Promise<SubcontractorMergeList> {
    return { items: [...(await this.merges.list())] };
  }
}

/** POST /subcontractor-merges: one name counts as another from now on, in every live figure. Audited with the reason. */
@Injectable()
export class MergeSubcontractors {
  constructor(
    @Inject(SUBCONTRACTOR_MERGES) private readonly merges: SubcontractorMergeRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(input: CreateSubcontractorMerge, actorId: string): Promise<SubcontractorMerge> {
    return this.unitOfWork.run(async () => {
      const existing = (await this.merges.listForChange()).map(aliasOf);
      const alias = planSubcontractorMerge(existing, input.from, input.into);
      const { reason } = input;
      const merge = await this.merges.create({ ...alias, fromName: input.from, reason, mergedById: actorId });
      await this.audit.record({
        ...MERGE_ENTRY,
        actorId,
        action: 'subcontractor.merged',
        entityId: merge.id,
        reason,
        before: null,
        after: auditFields(merge),
      });
      return merge;
    });
  }
}

/** POST /subcontractor-merges/{mergeId}/undo: both names count on their own again. Audited with the reason. */
@Injectable()
export class UndoMerge {
  constructor(
    @Inject(SUBCONTRACTOR_MERGES) private readonly merges: SubcontractorMergeRepository,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(mergeId: string, input: UndoSubcontractorMerge, actorId: string): Promise<void> {
    return this.unitOfWork.run(async () => {
      const merge = (await this.merges.listForChange()).find((m) => m.id === mergeId);
      if (merge === undefined) throw new SubcontractorMergeNotFoundError(mergeId);
      await this.merges.remove(mergeId);
      await this.audit.record({
        ...MERGE_ENTRY,
        actorId,
        action: 'subcontractor.merge_undone',
        entityId: mergeId,
        reason: input.reason,
        before: { ...auditFields(merge), reason: merge.reason, mergedById: merge.mergedBy.id },
        after: null,
      });
    });
  }
}
