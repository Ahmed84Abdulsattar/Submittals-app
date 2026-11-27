import type { Submittal } from '@innovo/contracts';
import { fieldsOf, type FieldView } from './fields';

export type FieldGroupId = 'item' | 'parties' | 'review' | 'references' | 'notes' | 'file';

export interface FieldGroup {
  id: FieldGroupId;
  fields: FieldView[];
}

/** Which drawer group each field belongs to (v2-direction 14.3: Item, Parties, References; plus Review and Notes). */
const GROUP_OF: Readonly<Record<string, FieldGroupId>> = {
  category: 'item',
  group: 'item',
  location1: 'item',
  location2: 'item',
  location3: 'item',
  title: 'item',
  drawingNo: 'item',
  drawingTitle: 'item',
  sheetCount: 'item',
  materialItem: 'item',
  materialDescription: 'item',
  manufacturer: 'item',
  discipline: 'parties',
  subcontractor: 'parties',
  subconTransmittalNo: 'parties',
  dateReceivedFromSubcon: 'parties',
  consultantResponseRef: 'parties',
  transmittalToSubcon: 'parties',
  dateSentToSubcon: 'parties',
  plannedSubmissionDate: 'review',
  dateSubmitted: 'review',
  dateReturned: 'review',
  dueDate: 'review',
  daysUnderReview: 'review',
  consultantCode: 'review',
  submissionDelayDays: 'review',
  overdueDays: 'review',
  nextAction: 'review',
  folderLink: 'references',
  workflowRef: 'references',
  sampleRequired: 'references',
  sampleRef: 'references',
  clearCopy: 'notes',
  bbs: 'notes',
  sustainabilityReview: 'notes',
  remarks: 'notes',
};

const ORDER: readonly FieldGroupId[] = ['item', 'parties', 'review', 'references', 'notes', 'file'];

/** The four dates and the review counters the review track already shows: listed again only when they can be corrected. */
export const TRACK_FIELDS: ReadonlySet<string> = new Set([
  'plannedSubmissionDate',
  'dateSubmitted',
  'dateReturned',
  'dueDate',
  'daysUnderReview',
]);

const isBlank = (field: FieldView): boolean => field.value === null || field.value === '';

export interface GroupedFields {
  groups: FieldGroup[];
  /** Labels of blank fields, said once in a closing "Not filled: …" line instead of a row of dashes each. */
  notFilled: string[];
}

export interface GroupOptions {
  /** A field this caller may correct stays a row (with its Correct action) even when blank or on the track. */
  keep: (field: FieldView) => boolean;
}

/** The custom columns the file carries, as plain read-only fields. */
function customFieldsOf(row: Submittal): FieldView[] {
  return Object.entries(row.customFields).map(([key, value]) => ({
    key: `custom:${key}`,
    label: key,
    kind: 'text',
    value,
    calculated: false,
  }));
}

/** Every field of the row, grouped in template order; blank fields collapse into `notFilled`. */
export function groupFields(row: Submittal, { keep }: GroupOptions): GroupedFields {
  const byGroup = new Map<FieldGroupId, FieldView[]>();
  const notFilled: string[] = [];
  const all = [...fieldsOf(row), ...customFieldsOf(row)];
  for (const field of all) {
    const kept = keep(field);
    if (TRACK_FIELDS.has(field.key) && !kept) continue;
    if (isBlank(field) && !kept) {
      notFilled.push(field.label);
      continue;
    }
    const id = field.key.startsWith('custom:') ? 'file' : (GROUP_OF[field.key] ?? 'notes');
    byGroup.set(id, [...(byGroup.get(id) ?? []), field]);
  }
  return { groups: ORDER.flatMap((id) => (byGroup.has(id) ? [{ id, fields: byGroup.get(id) ?? [] }] : [])), notFilled };
}
