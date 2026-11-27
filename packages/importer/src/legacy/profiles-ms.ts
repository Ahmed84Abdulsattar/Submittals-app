import { LEGACY_STATUS_ALIASES, type StatusAliasTable } from '@innovo/domain';
import type { LegacyProfile } from './legacy-types';
import { defineLegacy } from './profiles-sd';

/** i125 material logs: D means "Information" there, not Rejected (legacy-logs.md), so D -> E. */
const I125_MS_ALIASES: StatusAliasTable = { ...LEGACY_STATUS_ALIASES, exact: { ...LEGACY_STATUS_ALIASES.exact, D: 'E' } };

const STD_HEADERS = { dateSubmitted: 'DATE SUBMITTED', dateReturned: 'DATE RETURNED', status: 'STATUS' } as const;
const I121_MS_COLUMNS = {
  submittalRef: 'B', rev: 'E', materialDescription: 'C', discipline: 'D', state: 'F', workflowRef: 'G', dateSubmitted: 'H',
  dateReturned: 'I', status: 'J', consultantResponseRef: 'L', manufacturer: 'N,O', subcontractor: 'P', subconTransmittalNo: 'Q',
  dateReceivedFromSubcon: 'R', transmittalToSubcon: 'S', remarks: 'T',
} as const;
const I121_MS_HEADERS = { submittalRef: 'Material Submittal Ref. No.', rev: 'Rev', dateSubmitted: 'Date Submitted', dateReturned: 'Date Returned', status: 'Status' } as const;
const I125_MS_COLUMNS = {
  submittalRef: 'I', rev: 'K', state: 'L', subcontractor: 'B', subconTransmittalNo: 'C', folderLink: 'D', discipline: 'E', manufacturer: 'F',
  workflowRef: 'H', materialDescription: 'J', dateSubmitted: 'M', dateReturned: 'O', status: 'Q', remarks: 'R',
} as const;
const I125_MS_HEADERS = { submittalRef: 'SUBMITTAL REF NO.', rev: 'REVISION', ...STD_HEADERS } as const;

/** Material legacy profiles (docs/data/legacy-import-mapping.md sections 2, 6, 8). No category column: CATEGORY_NOT_TRACKED. */
export const LEGACY_MS_PROFILES: readonly LegacyProfile[] = [
  defineLegacy({
    id: 'legacy-i120-ms-v1', project: 'i120', logType: 'MS', sheet: 'MS', headerRow: 16, suggestedReviewDays: { rev0: 7, resubmission: 7 },
    columns: {
      submittalRef: 'F', rev: 'H', state: 'I', subcontractor: 'B', manufacturer: 'C', subconTransmittalNo: 'D', workflowRef: 'E',
      discipline: 'G', materialDescription: 'J', dateSubmitted: 'K', dateReturned: 'L', status: 'M', sampleRequired: 'O',
      remarks: 'P', dateReceivedFromSubcon: 'Q', sampleRef: 'R',
    },
    headers: { submittalRef: 'MATERIAL SUBMITTAL REFERANCE NO.', rev: 'REVISION NO.', ...STD_HEADERS },
  }),
  defineLegacy({
    id: 'legacy-i121-ms-wp5-v1', project: 'i121', logType: 'MS', sheet: 'MAT-WP5-SE-AR-ID-VH', headerRow: 10,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: { ...I121_MS_COLUMNS, sustainabilityReview: 'U' }, headers: I121_MS_HEADERS,
  }),
  defineLegacy({
    id: 'legacy-i121-ms-wp6-v1', project: 'i121', logType: 'MS', sheet: 'MAT-WP6-LA', headerRow: 10,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: { ...I121_MS_COLUMNS, sampleRef: 'U' }, headers: I121_MS_HEADERS,
  }),
  defineLegacy({
    id: 'legacy-i125-ms-p08p09-v1', project: 'i125', logType: 'MS', sheet: 'Material Submittal (MAR)', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: I125_MS_COLUMNS, headers: I125_MS_HEADERS, statusAliases: I125_MS_ALIASES, helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i125-ms-p13-v1', project: 'i125', logType: 'MS', sheet: 'Material Submittal (MAR)', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: I125_MS_COLUMNS, headers: I125_MS_HEADERS, statusAliases: I125_MS_ALIASES, helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i125-ms-watermaster-v1', project: 'i125', logType: 'MS', sheet: 'Material Submittal (MAR)', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'J,M', rev: 'O', state: 'P', subcontractor: 'B', subconTransmittalNo: 'C', discipline: 'H', workflowRef: 'I',
      materialDescription: 'N', sampleRequired: 'Q', dateSubmitted: 'R', dateReturned: 'S', consultantResponseRef: 'T', status: 'V',
      remarks: 'W', sustainabilityReview: 'G', transmittalToSubcon: 'X',
    },
    headers: { submittalRef: 'SUBMITTAL REF NO. (P08)', rev: 'REVISION', ...STD_HEADERS },
    statusAliases: I125_MS_ALIASES, helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i128-ms-v1', project: 'i128', logType: 'MS', sheet: 'Material Submittals Log', headerRow: 13,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'H', rev: 'K', state: 'L', subcontractor: 'B', manufacturer: 'C', subconTransmittalNo: 'D', discipline: 'E',
      workflowRef: 'F', folderLink: 'G', materialDescription: 'I', sampleRequired: 'J', dateSubmitted: 'M', dateReturned: 'N',
      status: 'P', remarks: 'Q',
    },
    headers: { submittalRef: 'SUBMITTAL REF NO.', rev: 'REVISION', ...STD_HEADERS },
  }),
  defineLegacy({
    id: 'legacy-i129-ms-v1', project: 'i129', logType: 'MS', sheet: 'MT', headerRow: 16, suggestedReviewDays: { rev0: 14, resubmission: 14 },
    columns: {
      submittalRef: 'G', rev: 'I', state: 'J', subcontractor: 'B', manufacturer: 'C', subconTransmittalNo: 'F', discipline: 'H',
      materialDescription: 'K', workflowRef: 'L', dateSubmitted: 'M', dateReturned: 'N', status: 'O', transmittalToSubcon: 'Q',
      remarks: 'S', dateReceivedFromSubcon: 'T', sampleRef: 'U',
    },
    headers: { submittalRef: 'MATERIAL SUBMITTAL REFERANCE NO.', rev: 'REVISION NO.', ...STD_HEADERS },
    helperColumns: true,
  }),
  defineLegacy({
    id: 'legacy-i134-ms-v1', project: 'i134', logType: 'MS', sheet: 'MS', headerRow: 17, suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: {
      submittalRef: 'A', rev: 'D', state: 'E', discipline: 'F', dateReceivedFromSubcon: 'G', subcontractor: 'H', materialDescription: 'I',
      manufacturer: 'J', dateSubmitted: 'K', dateReturned: 'L', status: 'N', remarks: 'O', midpDocNo: 'B',
    },
    headers: { submittalRef: 'MS REF#', rev: 'REV. NO.', dateSubmitted: 'SUBMITTED DATE', dateReturned: 'RECEIVED DATE', status: 'STATUS' },
    midpInRemarks: true,
  }),
];
