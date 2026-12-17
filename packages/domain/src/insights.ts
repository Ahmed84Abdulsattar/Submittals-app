// What comes next, what moved and what needs putting right (docs/05 sections 16 to 18)
export { isAhead, nextStepOf, type LookAhead, type NextStep } from './rules/look-ahead';
export { monthChange, previousClosedMonth, type MonthFigure, type MonthFigureId } from './snapshot/month-change';
export { computeReviewTimes } from './kpi/review-times';
export type { DisciplineReviewTime, ReviewTime, ReviewTimes, RevisionReviewTime } from './kpi/review-times';
export { checkRows } from './rules/data-checks';
export type { CheckableRow, DataCheckId, DataCheckItem, DataCheckResult } from './rules/data-checks';
export { lookAlikeSubcontractors, type LookAlike } from './rules/look-alike';
export { countUpdates, latestFile, periodStart, sumUpdates, updatesSince } from './history/updates';
export type { FiledRow, LatestFile, LoggedChange, LoggedRow, UpdateCounts, UpdateGroup, UpdateGroupId, UpdateItem, UpdatePeriod, UpdatesInput } from './history/updates';
export { UPDATE_PAGE_SIZE, pageGroups } from './history/group-page';
export type { GroupPage, GroupPageQuery, SearchableItem } from './history/group-page';
export { submittalKeyOf, type SubmittalRefOf } from './rules/revision';
export { titleOfRow } from './submittal';
