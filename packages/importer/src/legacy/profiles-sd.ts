import { LEGACY_STATUS_ALIASES } from '@innovo/domain';
import type { LegacyProfile } from './legacy-types';

type Input = Omit<LegacyProfile, 'firstDataRow' | 'statusAliases' | 'locations' | 'categoryTracked' | 'helperColumns'> &
  Partial<Pick<LegacyProfile, 'statusAliases' | 'locations' | 'categoryTracked' | 'helperColumns'>>;

/** Fills the defaults shared by the legacy profiles: data starts under the header, category tracked, standard aliases. */
export function defineLegacy(input: Input): LegacyProfile {
  return {
    firstDataRow: input.headerRow + 1,
    statusAliases: LEGACY_STATUS_ALIASES,
    locations: {},
    categoryTracked: input.logType === 'SD',
    helperColumns: false,
    ...input,
  };
}

/** Shop Drawing legacy profiles (docs/data/legacy-import-mapping.md sections 2, 5, 8). One source row = one drawing. */
export const LEGACY_SD_PROFILES: readonly LegacyProfile[] = [
  defineLegacy({
    id: 'legacy-i120-sd-v1', project: 'i120', logType: 'SD', sheet: 'SDS', headerRow: 15, suggestedReviewDays: { rev0: 7, resubmission: 7 },
    columns: {
      submittalRef: 'H', rev: 'K', state: 'L', subcontractor: 'B', subconTransmittalNo: 'C', category: 'D', zone: 'E', level: 'F',
      workflowRef: 'G', title: 'I', discipline: 'J', drawingNo: 'M', drawingTitle: 'N', dateSubmitted: 'O', dateReturned: 'P',
      status: 'Q', remarks: 'S',
    },
    headers: { submittalRef: 'SD SUBMITTAL REFERANCE NO.', rev: 'REVISION', dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' },
    locations: { location3: ['zone', 'level'] },
  }),
  defineLegacy({
    id: 'legacy-i121-sd-v1', project: 'i121', logType: 'SD', sheet: 'SD-AR-ID', headerRow: 13, suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'B', rev: 'E', state: 'F', drawingNo: 'C', title: 'D', drawingTitle: 'AB', workflowRef: 'G', category: 'H',
      discipline: 'I', mansionNo: 'J', area: 'K', typeCode: 'L', level: 'M', subcontractor: 'N', dateSubmitted: 'O',
      dateReturned: 'P', status: 'Q', remarks: 'Y', clearCopy: 'Z', bbs: 'AA',
    },
    headers: { submittalRef: 'Cover Sheet Transmital No.', rev: 'Rev', dateSubmitted: 'Submitted Date', dateReturned: 'Reply Date', status: 'Status' },
    locations: { location1: ['area'], location2: ['mansionNo'], location3: ['typeCode', 'level'], cuts: { area: 'beforeDot' } },
  }),
  defineLegacy({
    id: 'legacy-i125-sd-p08p09-v1', project: 'i125', logType: 'SD', sheet: 'Shop Drawing (SD)', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'G', rev: 'H', state: 'I', subcontractor: 'B', subconTransmittalNo: 'C', discipline: 'D', workflowRef: 'E',
      title: 'F', drawingNo: 'J', drawingTitle: 'K', sheetCount: 'L', package: 'M', area: 'N', folderLink: 'O', category: 'P',
      dateSubmitted: 'Q', dateReturned: 'S', status: 'U', remarks: 'V',
    },
    headers: { submittalRef: 'SUBMITTAL REF NO.', rev: 'REVISION', dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' },
    locations: { location1: ['package'], location2: ['area'], cuts: { area: 'firstBlock' } },
    helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i125-sd-watermaster-v1', project: 'i125', logType: 'SD', sheet: 'Shop Drawing (SD)', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'H', rev: 'J', state: 'K', drawingNo: 'L', drawingTitle: 'M', sheetCount: 'N', category: 'P', dateSubmitted: 'Q',
      dateReturned: 'R', status: 'U', remarks: 'V', package: 'G', title: 'I', discipline: 'E', workflowRef: 'F', subcontractor: 'B',
      subconTransmittalNo: 'C',
    },
    headers: { submittalRef: 'SUBMITTAL REF NO.', rev: 'REVISION', dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' },
    locations: { location1: ['package'] },
    helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i128-sd-v1', project: 'i128', logType: 'SD', sheet: 'Shop Drawing (SD)', headerRow: 13, suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'G', rev: 'I', state: 'J', subcontractor: 'B', subconTransmittalNo: 'C', discipline: 'D', workflowRef: 'E',
      folderLink: 'F', title: 'H', drawingNo: 'K', drawingTitle: 'L', building: 'N', category: 'O', dateSubmitted: 'P',
      dateReturned: 'Q', status: 'S', remarks: 'T', bbs: 'W',
    },
    headers: { submittalRef: 'SHOP DRAWING REFERENCE', rev: 'REV', dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' },
    locations: { location2: ['building'] },
    helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i129-sd-v1', project: 'i129', logType: 'SD', sheet: 'SDS', headerRow: 16, suggestedReviewDays: { rev0: 14, resubmission: 14 },
    columns: {
      submittalRef: 'H', rev: 'K', state: 'L', subcontractor: 'B', category: 'D', level: 'E', zone: 'F', workflowRef: 'P,G', title: 'J',
      drawingNo: 'M', discipline: 'N', drawingTitle: 'O', dateSubmitted: 'Q', dateReturned: 'R', status: 'S', remarks: 'V',
    },
    headers: { submittalRef: 'SD SUBMITTAL REFERANCE NO.', rev: 'Rev.', dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' },
    locations: { location3: ['zone', 'level'] },
    helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i134-sd-v1', project: 'i134', logType: 'SD', sheet: 'SDS', headerRow: 18, suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'A', rev: 'D', state: 'E', subconTransmittalNo: 'B', discipline: 'F', subcontractor: 'H', title: 'I', drawingNo: 'J',
      drawingTitle: 'L', dateSubmitted: 'M', dateReturned: 'N', status: 'P', remarks: 'R',
    },
    headers: { submittalRef: 'SD REF#', rev: 'REV. NO.', dateSubmitted: 'SUBMITTED DATE', dateReturned: 'RECEIVED DATE', status: 'STATUS' },
    categoryTracked: false,
  }),
];
