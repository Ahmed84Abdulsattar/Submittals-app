import { IssueCategoryListSchema, type IssueCategoryList, type IssueType } from '@innovo/contracts';
import { groupIssuesByCategory } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { ISSUE_REPOSITORY, type IssueRepository } from './ports';

/**
 * GET /issues/by-category (issues:read, ADR-0023): open and closed issues per category over the whole sheet. The
 * database counts each category text and status; the domain joins spellings and orders the groups.
 */
@Injectable()
export class ListIssueCategories {
  constructor(@Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository) {}

  async execute(type: IssueType): Promise<IssueCategoryList> {
    const items = groupIssuesByCategory(await this.issues.countByCategory(type));
    return IssueCategoryListSchema.parse({ type, items });
  }
}
