import { z } from 'zod';

/**
 * Which log a row belongs to: Shop Drawing, Material Submittal or As Built (the template sheet names). The three logs are
 * always viewed and counted separately (D40); As Built has exactly the Shop Drawing template's columns and rules (D41).
 */
export const LOG_TYPES = ['SD', 'MS', 'AB'] as const;
export const LogTypeSchema = z.enum(LOG_TYPES);
/** "Shop Drawings", "Materials", "As Built": one wording for the web and the API, kept with the domain's log types. */
export { LOG_TYPE_NAMES } from '@innovo/domain';

/** Log types with an old-format (legacy) importer (ADR-0011); As Built has none (D41). */
export const LEGACY_LOG_TYPES = ['SD', 'MS'] as const;
export const LegacyLogTypeSchema = z.enum(LEGACY_LOG_TYPES);

/** L = latest, S = superseded by a higher Rev., X = terminated (consultant code TR). Docs/05 section 4. */
export const REVISION_STATES = ['L', 'S', 'X'] as const;
export const RevisionStateSchema = z.enum(REVISION_STATES);

/** Consultant codes as entered (after normalising: Code 2 -> B, W -> TR). */
export const CONSULTANT_CODES = ['A', 'B', 'C', 'D', 'E', 'TR'] as const;
export const ConsultantCodeSchema = z.enum(CONSULTANT_CODES);

/** Status of a row: the consultant code, else UR (submitted, no code) or NS (planned, not submitted). */
export const STATUS_CODES = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'] as const;
export const StatusSchema = z.enum(STATUS_CODES);

/** KPI bucket of a status: A+B approved, UR under review, C+D rejected, NS not submitted, E+TR other. */
export const STATUS_GROUPS = [
  'APPROVED',
  'UNDER_REVIEW',
  'REJECTED',
  'NOT_SUBMITTED',
  'OTHER',
] as const;
export const StatusGroupSchema = z.enum(STATUS_GROUPS);

/** Where a row came from: the unified template or a transitional legacy log (ADR-0011). */
export const RowSourceSchema = z.enum(['UNIFIED', 'LEGACY']);

/** Overdue Days is read from the Excel, except for legacy rows (no such column), where it is calculated. */
export const OverdueSourceSchema = z.enum(['EXCEL', 'CALCULATED']);

export type ConsultantCode = z.infer<typeof ConsultantCodeSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type LogType = z.infer<typeof LogTypeSchema>;
export type LegacyLogType = z.infer<typeof LegacyLogTypeSchema>;
export type RevisionState = z.infer<typeof RevisionStateSchema>;
export type StatusGroup = z.infer<typeof StatusGroupSchema>;
export type RowSource = z.infer<typeof RowSourceSchema>;
export type OverdueSource = z.infer<typeof OverdueSourceSchema>;
