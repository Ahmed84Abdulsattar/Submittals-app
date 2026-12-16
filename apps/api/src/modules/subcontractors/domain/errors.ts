import { DomainError } from '@innovo/domain';

/** No such merge: it was undone already, or the id is not an id at all. */
export class SubcontractorMergeNotFoundError extends DomainError {
  readonly code = 'SUBCONTRACTOR_MERGE_NOT_FOUND';

  constructor(readonly mergeId: string) {
    super('This merge was not found. It may have been undone already.');
    this.name = 'SubcontractorMergeNotFoundError';
  }
}
