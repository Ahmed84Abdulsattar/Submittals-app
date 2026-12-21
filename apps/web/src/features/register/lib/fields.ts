import { formatDate } from '@innovo/ui';
import type { AbSubmittal, CorrectionValue, MsSubmittal, SdSubmittal, Submittal } from '@innovo/contracts';

/** Shop Drawing and As Built rows: the same template columns (D41). */
type DrawingSubmittal = SdSubmittal | AbSubmittal;
import { formatValue } from './labels';

/** How a field is typed in the correction form (the server validates the value again). */
export type FieldKind = 'text' | 'date' | 'count' | 'code';

export interface FieldView {
  /** The field name used by corrections and the correctable list. */
  key: string;
  label: string;
  kind: FieldKind;
  /** Raw value as the row holds it (effective, corrections applied). */
  value: CorrectionValue;
  /** Calculated by the domain rules: never correctable, shown for reference. */
  calculated: boolean;
}

interface Spec<S> {
  key: keyof S & string;
  label: string;
  kind?: FieldKind;
  calculated?: boolean;
}

const sd: Spec<DrawingSubmittal>[] = [
  { key: 'folderLink', label: 'Folder link' },
  { key: 'category', label: 'Category' },
  { key: 'location1', label: 'Location 1' },
  { key: 'location2', label: 'Location 2' },
  { key: 'location3', label: 'Location 3' },
  { key: 'title', label: 'Title' },
  { key: 'drawingNo', label: 'Drawing No.' },
  { key: 'drawingTitle', label: 'Drawing title' },
  { key: 'sheetCount', label: 'Sheet count', kind: 'count' },
  { key: 'discipline', label: 'Discipline', calculated: true },
  { key: 'subcontractor', label: 'Subcontractor' },
  { key: 'subconTransmittalNo', label: 'Subcon transmittal No.' },
  { key: 'workflowRef', label: 'Workflow Ref.' },
  { key: 'clearCopy', label: 'Clear copy' },
  { key: 'bbs', label: 'BBS' },
];

const ms: Spec<MsSubmittal>[] = [
  { key: 'folderLink', label: 'Folder link' },
  { key: 'category', label: 'Category', calculated: true },
  { key: 'group', label: 'Group', calculated: true },
  { key: 'materialItem', label: 'Material item' },
  { key: 'materialDescription', label: 'Material description' },
  { key: 'manufacturer', label: 'Manufacturer' },
  { key: 'discipline', label: 'Discipline', calculated: true },
  { key: 'subcontractor', label: 'Subcontractor' },
  { key: 'subconTransmittalNo', label: 'Subcon transmittal No.' },
  { key: 'dateReceivedFromSubcon', label: 'Received from subcon', kind: 'date' },
  { key: 'workflowRef', label: 'Aconex / Workflow Ref.' },
  { key: 'consultantResponseRef', label: 'Consultant response Ref.' },
  { key: 'sampleRequired', label: 'Sample required' },
  { key: 'sampleRef', label: 'Sample Ref.' },
  { key: 'sustainabilityReview', label: 'Sustainability review' },
  { key: 'transmittalToSubcon', label: 'Transmittal to subcon' },
  { key: 'dateSentToSubcon', label: 'Sent to subcon', kind: 'date' },
  { key: 'nextAction', label: 'Next action', calculated: true },
];

/** Fields both logs share, placed after the log specific ones, in the template's order. */
const shared: Spec<Submittal>[] = [
  { key: 'plannedSubmissionDate', label: 'Planned submission', kind: 'date' },
  { key: 'dateSubmitted', label: 'Date submitted', kind: 'date' },
  { key: 'dateReturned', label: 'Date returned', kind: 'date' },
  { key: 'consultantCode', label: 'Consultant code', kind: 'code' },
  { key: 'dueDate', label: 'Due date', kind: 'date', calculated: true },
  { key: 'submissionDelayDays', label: 'Submission delay (days)', kind: 'count', calculated: true },
  { key: 'daysUnderReview', label: 'Days under review', kind: 'count', calculated: true },
  { key: 'overdueDays', label: 'Overdue days', kind: 'count' },
  { key: 'remarks', label: 'Remarks' },
];

function read<S extends object>(row: S, specs: readonly Spec<S>[]): FieldView[] {
  return specs.map((spec) => {
    const value: unknown = row[spec.key];
    return {
      key: spec.key,
      label: spec.label,
      kind: spec.kind ?? 'text',
      calculated: spec.calculated ?? false,
      value: typeof value === 'string' || typeof value === 'number' ? value : null,
    };
  });
}

/** Every field of the row in template order: the log's own columns, then the common ones. */
export function fieldsOf(row: Submittal): FieldView[] {
  const own = row.logType === 'MS' ? read(row, ms) : read(row, sd);
  return [...own, ...read<Submittal>(row, shared)];
}

/** A field value as shown: dates as "01 Sep 2026", blanks as a dash, everything else as in Excel. */
export function displayField(kind: FieldKind, value: CorrectionValue): string {
  if (kind === 'date' && typeof value === 'string') return formatDate(value);
  return formatValue(value);
}

/** Label and kind of a field by its name, for records that only carry the name (corrections, conflicts). */
export function describeField(logType: Submittal['logType'], key: string): { label: string; kind: FieldKind } {
  const specs: readonly { key: string; label: string; kind?: FieldKind }[] = [...(logType === 'MS' ? ms : sd), ...shared];
  const found = specs.find((spec) => spec.key === key);
  return { label: found?.label ?? key, kind: found?.kind ?? 'text' };
}
