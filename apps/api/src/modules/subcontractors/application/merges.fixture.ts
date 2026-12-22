import type { SubcontractorMerge } from '@innovo/contracts';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';
import type { NewSubcontractorMerge, SubcontractorMergeRepository } from './ports';

export class MemoryMerges implements SubcontractorMergeRepository {
  items: SubcontractorMerge[] = [];
  private created = 0;

  list() {
    return Promise.resolve(this.items);
  }

  listForChange() {
    return this.list();
  }

  create(m: NewSubcontractorMerge): Promise<SubcontractorMerge> {
    this.created += 1;
    const merge: SubcontractorMerge = {
      id: `m${this.created}`,
      from: { key: m.fromKey, name: m.fromName },
      into: { key: m.toKey, name: m.toName },
      reason: m.reason,
      mergedBy: { id: m.mergedById, name: m.mergedById },
      mergedAt: '2026-12-15T08:00:00.000Z',
    };
    this.items = [merge, ...this.items];
    return Promise.resolve(merge);
  }

  remove(mergeId: string): Promise<void> {
    this.items = this.items.filter((m) => m.id !== mergeId);
    return Promise.resolve();
  }
}

export { RecordingAuditTrail as MemoryMergeAudit };

export const directly = new ImmediateUnitOfWork();
