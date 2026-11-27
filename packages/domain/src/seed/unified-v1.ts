import type { DisciplineDefinition, ProjectSettings, StatusCodeDefinition } from '../project';

/**
 * Unified template v1 defaults (docs/05 §4–5, Lists sheet J–O; docs/data/reference/sd-lists.csv). Data for the mock API,
 * new projects and tests only; rules never import this (ESLint rule in this package). Categories, material items and
 * locations come from each file's Lists sheet (built-in fallback in `packages/importer`).
 */
export const DEFAULT_REJECTION_TARGET = 0.1;

/**
 * Review days (Rev 0 and resubmission) of a project created without a file's I4 / I5: admin creation (POST /projects,
 * ADR-0011 A3 review) when the body omits them. An admin changes them in the project settings.
 */
export const NEW_PROJECT_REVIEW_DAYS = 14;

export const UNIFIED_V1_STATUS_CODES: readonly StatusCodeDefinition[] = [
  {
    code: 'A',
    description: 'Approved',
    nextAction: 'Proceed',
    category: 'APPROVED',
    inDistribution: true,
  },
  {
    code: 'B',
    description: 'Approved as Noted',
    nextAction: 'Proceed – incorporate comments / issue clear copy',
    category: 'APPROVED',
    inDistribution: true,
  },
  {
    code: 'C',
    description: 'Revise & Resubmit',
    nextAction: 'Contractor to resubmit',
    category: 'REJECTED',
    inDistribution: true,
  },
  {
    code: 'D',
    description: 'Rejected',
    nextAction: 'Contractor to resubmit',
    category: 'REJECTED',
    inDistribution: false,
  },
  {
    code: 'E',
    description: 'For Information / Record',
    nextAction: 'Closed',
    category: 'OTHER',
    inDistribution: false,
  },
  {
    code: 'TR',
    description: 'Terminated / Cancelled',
    nextAction: 'Closed',
    category: 'OTHER',
    inDistribution: false,
  },
  {
    code: 'UR',
    description: 'Under Review',
    nextAction: 'Awaiting consultant',
    category: 'UNDER_REVIEW',
    inDistribution: true,
  },
  {
    code: 'NS',
    description: 'Not Submitted (Planned)',
    nextAction: 'Contractor to submit',
    category: 'NOT_SUBMITTED',
    inDistribution: true,
  },
];

/** The 9 canonical disciplines and their variants (D48); mirrors docs/data/reference/disciplines.csv. */
export const UNIFIED_V1_DISCIPLINES: readonly DisciplineDefinition[] = [
  { code: 'GEN', name: 'General / Project-wide', variants: [] },
  { code: 'STU', name: 'Structural', variants: ['STR', 'ST'] },
  { code: 'CIVIL', name: 'Civil & Infrastructure', variants: ['CIV'] },
  { code: 'ARC', name: 'Architectural', variants: ['AR'] },
  { code: 'INT', name: 'Interior Design', variants: ['ID'] },
  { code: 'VET', name: 'Vertical Transportation', variants: ['VT', 'VTR'] },
  { code: 'LAN', name: 'Landscape', variants: ['LA', 'LS'] },
  { code: 'BMU', name: 'Façade', variants: ['FAC'] },
  { code: 'OT', name: 'Others', variants: [], fallback: true },
];

/** Settings of a new project before its Lists are read: template defaults, review days from I4 / I5. */
export function defaultProjectSettings(
  reviewDaysRev0: number,
  reviewDaysResubmission: number,
): ProjectSettings {
  return {
    reviewDaysRev0,
    reviewDaysResubmission,
    rejectionTarget: DEFAULT_REJECTION_TARGET,
    statusCodes: UNIFIED_V1_STATUS_CODES,
    disciplines: UNIFIED_V1_DISCIPLINES,
    categories: [],
    materialItems: [],
    locations: { location1: [], location2: [], location3: [] },
  };
}
