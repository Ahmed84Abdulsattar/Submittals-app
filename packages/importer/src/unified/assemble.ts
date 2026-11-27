import { usesShopDrawingTemplate, type SubmittalRowData } from '@innovo/domain';
import type { ConsultantCode } from '@innovo/domain';
import type { FieldValue, ParsedRow } from './types';
import type { UnifiedField } from './profile';

const str = (v: FieldValue | undefined): string | null => (typeof v === 'string' ? v : null);
const num = (v: FieldValue | undefined): number | null => (typeof v === 'number' ? v : null);

/**
 * Typed values of one parsed row to the domain record (input columns only; the calculated columns are derived by the
 * domain). `code` is the already normalised consultant code. SD/AB-only fields stay null on MS rows and vice versa.
 */
export function toRowData(parsed: ParsedRow, code: ConsultantCode | null): SubmittalRowData {
  const get = (field: UnifiedField): FieldValue | undefined => parsed.values[field];
  return {
    ...coreFields(parsed, get),
    ...optionalFields(get),
    consultantCode: code,
    customFields: parsed.custom,
    source: 'UNIFIED',
    sourceFileId: null,
    sourceRow: parsed.row,
    drawings: [],
    retired: false,
  };
}

type Getter = (field: UnifiedField) => FieldValue | undefined;

function coreFields(parsed: ParsedRow, get: Getter) {
  const sd = usesShopDrawingTemplate(parsed.logType);
  return {
    logType: parsed.logType,
    submittalRef: str(get('submittalRef')) ?? '',
    rev: num(get('rev')) ?? 0,
    folderLink: str(get('folderLink')),
    category: sd ? str(get('category')) : null,
    materialItem: sd ? null : str(get('materialItem')),
    sourceDiscipline: null,
    title: sd ? str(get('title')) : null,
    materialDescription: sd ? null : str(get('materialDescription')),
    subcontractor: str(get('subcontractor')),
    subconTransmittalNo: str(get('subconTransmittalNo')),
    workflowRef: str(get('workflowRef')),
    plannedSubmissionDate: str(get('plannedSubmissionDate')),
    dateSubmitted: str(get('dateSubmitted')),
    dateReturned: str(get('dateReturned')),
    overdueDays: num(get('overdueDays')) ?? 0,
    overdueSource: 'EXCEL' as const,
    remarks: str(get('remarks')),
  };
}

function optionalFields(get: Getter) {
  return {
    location1: str(get('location1')),
    location2: str(get('location2')),
    location3: str(get('location3')),
    drawingNo: str(get('drawingNo')),
    drawingTitle: str(get('drawingTitle')),
    sheetCount: num(get('sheetCount')),
    clearCopy: str(get('clearCopy')),
    bbs: str(get('bbs')),
    manufacturer: str(get('manufacturer')),
    dateReceivedFromSubcon: str(get('dateReceivedFromSubcon')),
    consultantResponseRef: str(get('consultantResponseRef')),
    sampleRequired: str(get('sampleRequired')),
    sampleRef: str(get('sampleRef')),
    sustainabilityReview: str(get('sustainabilityReview')),
    transmittalToSubcon: str(get('transmittalToSubcon')),
    dateSentToSubcon: str(get('dateSentToSubcon')),
  };
}
