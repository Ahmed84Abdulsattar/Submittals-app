import { defaultProjectSettings, type ProjectSettings, type SubmittalRowData } from '@innovo/domain';
import type { StoredRow } from './row-model';

/** Test builders for `submittals` (domain, application and HTTP-layer tests). Never imported by production code. */

const BLANK: SubmittalRowData = {
  logType: 'SD',
  submittalRef: 'T-0001',
  rev: 0,
  folderLink: null,
  category: null,
  materialItem: null,
  sourceDiscipline: null,
  title: null,
  subcontractor: null,
  subconTransmittalNo: null,
  workflowRef: null,
  plannedSubmissionDate: null,
  dateSubmitted: null,
  dateReturned: null,
  consultantCode: null,
  overdueDays: 0,
  overdueSource: 'EXCEL',
  remarks: null,
  location1: null,
  location2: null,
  location3: null,
  drawingNo: null,
  drawingTitle: null,
  sheetCount: null,
  clearCopy: null,
  bbs: null,
  materialDescription: null,
  manufacturer: null,
  dateReceivedFromSubcon: null,
  consultantResponseRef: null,
  sampleRequired: null,
  sampleRef: null,
  sustainabilityReview: null,
  transmittalToSubcon: null,
  dateSentToSubcon: null,
  customFields: {},
  source: 'UNIFIED',
  sourceFileId: 'file-1',
  sourceRow: 5,
  drawings: [],
  retired: false,
};

/** A blank unified SD row; override what a test needs. */
export function rowData(overrides: Partial<SubmittalRowData> = {}): SubmittalRowData {
  return { ...BLANK, ...overrides };
}

let counter = 0;

/** A stored row around `rowData` (key from log type, ref and rev, like `rowKeyOf`). */
export function storedRow(
  overrides: Partial<SubmittalRowData> = {},
  lifecycle: Partial<Pick<StoredRow, 'id' | 'removedAt' | 'retiredAt' | 'rowKey'>> = {},
): StoredRow {
  const data = rowData(overrides);
  counter += 1;
  return {
    id: lifecycle.id ?? `row-${counter}`,
    projectId: 'project-1',
    rowKey:
      lifecycle.rowKey ??
      [data.logType, data.source, data.submittalRef.toUpperCase(), String(data.rev)].join('|'),
    data,
    sourceFile: { id: 'file-1', name: 'SD-Log.xlsx' },
    sheet: 'SD Log',
    warnings: [],
    readModel: { revisionState: 'L', status: null, discipline: null, groupName: null },
    removedAt: lifecycle.removedAt ?? null,
    retiredAt: lifecycle.retiredAt ?? null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  };
}

/** Unified v1 settings with review days 14 / 14 and a couple of categories and material items. */
export function testSettings(): ProjectSettings {
  return {
    ...defaultProjectSettings(14, 14),
    categories: [
      { name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'STR' },
      { name: '2.01 Joinery', group: '2. Architecture', groupCode: 'A', defaultDiscipline: 'ARC' },
    ],
    materialItems: [{ name: 'Ready mix concrete', category: '1.04 Concrete Works' }],
  };
}

export const TODAY = '2026-10-19';
