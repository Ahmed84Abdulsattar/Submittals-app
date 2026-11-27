import { Inject, Injectable } from '@nestjs/common';
import type { ReviewDecision } from '@innovo/importer';
import { NotPermittedError } from '../domain/errors';
import type { Actor } from './ports';
import { REVIEW_ROWS, type ReviewCounts, type ReviewFilter, type ReviewRows, type ReviewRowView } from './review-ports';

/** D33: the rows held for review, across files or of one file, with the counts of the whole filter (admins). */
@Injectable()
export class ListReviewRows {
  constructor(@Inject(REVIEW_ROWS) private readonly reviews: ReviewRows) {}

  async execute(
    actor: Actor,
    filter: ReviewFilter,
    decision: readonly ReviewDecision[] | undefined,
    window: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: ReviewRowView[]; readonly total: number; readonly counts: ReviewCounts }> {
    if (!actor.isAdmin) throw new NotPermittedError('sync:manage');
    const [page, counts] = await Promise.all([this.reviews.search(filter, decision, window), this.reviews.countsFor(filter)]);
    return { ...page, counts };
  }
}
