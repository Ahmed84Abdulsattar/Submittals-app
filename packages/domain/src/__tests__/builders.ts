import type { ProjectSettings } from '../project';
import { normaliseConsultantCode } from '../rules/consultant-code';
import { defaultProjectSettings } from '../seed/unified-v1';
import type { SubmittalRowData } from '../submittal';
import { MS_SAMPLE } from './ms-sample.fixture';
import { CATEGORIES, LOCATIONS, MATERIAL_ITEMS } from './unified-lists.fixture';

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
  sourceRow: null,
  drawings: [],
  retired: false,
};

/** A blank unified SD row; override what a test needs. */
export function row(overrides: Partial<SubmittalRowData> = {}): SubmittalRowData {
  return { ...BLANK, ...overrides };
}

/** Unified v1 settings with the template Lists (all 46 categories; the material items of the MS sample). */
export function unifiedSettings(reviewDaysRev0 = 14, reviewDaysResubmission = 14): ProjectSettings {
  return {
    ...defaultProjectSettings(reviewDaysRev0, reviewDaysResubmission),
    categories: CATEGORIES.map(([name, group, groupCode, defaultDiscipline]) => ({
      name,
      group,
      groupCode,
      defaultDiscipline,
    })),
    materialItems: MATERIAL_ITEMS.map(([name, category]) => ({ name, category })),
    locations: LOCATIONS,
  };
}

/** The 51 rows of the Material template sample as importer output (report date 2026-10-19, review days 14/14). */
export function msSampleRows(): SubmittalRowData[] {
  return MS_SAMPLE.map(
    ([
      sourceRow,
      submittalRef,
      rev,
      materialItem,
      subcontractor,
      planned,
      submitted,
      returned,
      code,
      overdue,
    ]) =>
      row({
        logType: 'MS',
        sourceRow,
        submittalRef,
        rev,
        materialItem,
        subcontractor,
        plannedSubmissionDate: planned,
        dateSubmitted: submitted,
        dateReturned: returned,
        consultantCode: normaliseConsultantCode(code).code,
        overdueDays: overdue ?? 0,
      }),
  );
}
