/** What moved: the changes of the logs over time (docs/05 section 17) and who holds a submittal. */
export { countUpdates, latestFile, periodStart, sumUpdates, updatesSince } from './updates';
export type {
  FiledRow,
  LatestFile,
  LoggedChange,
  LoggedRow,
  UpdateCounts,
  UpdateGroup,
  UpdateGroupId,
  UpdateItem,
  UpdatePeriod,
  UpdatesInput,
} from './updates';
export { UPDATE_PAGE_SIZE, pageGroups } from './group-page';
export type { GroupPage, GroupPageQuery, SearchableItem } from './group-page';
export { fieldChangesOf } from './field-changes';
export type { FieldChange } from './field-changes';
export { holderStages } from './holders';
export type { Holder, HolderStage, RevisionDates } from './holders';
