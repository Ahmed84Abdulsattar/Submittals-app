import { z } from 'zod';
import {
  IdListSchema,
  IdSchema,
  IsoDateTimeSchema,
  LongTextSchema,
  MAX_FILTER_VALUES,
  MAX_LONG_TEXT,
  PageParamsSchema,
  pageOf,
} from './common';
import { LogTypeSchema } from './enums';
import { checkExportPeriod, exportPeriodFields } from './export-period';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

/** Technical Manager corrections: field-level overrides on top of the Excel value, never written back (ADR-0012). */

export const CorrectionValueSchema = z.union([LongTextSchema, z.number()]).nullable();

export const CorrectionStatusSchema = z.enum(['ACTIVE', 'CONFLICT', 'RESOLVED', 'WITHDRAWN']);
export const CorrectionResolutionSchema = z.enum(['AUTO_MATCHED', 'ACCEPT_EXCEL']);

/** Stable identity of a row: survives a re-sync (the row id may change). */
export const RowIdentitySchema = z.object({
  logType: LogTypeSchema,
  submittalRef: z.string(),
  rev: z.number().int().min(0),
});

const UserRefSchema = z.object({ id: IdSchema, name: z.string() });

export const CorrectionSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  submittalId: IdSchema,
  rowIdentity: RowIdentitySchema,
  /** Where the row sits in the Excel file in use (sheet name and row number); null when the row is gone. */
  sheet: z.string().nullable(),
  rowNumber: z.number().int().min(1).nullable(),
  field: z.string(),
  /** The Excel value when the correction was made (refreshed when the Technical Manager keeps a correction in conflict). */
  excelValue: CorrectionValueSchema,
  correctedValue: CorrectionValueSchema,
  reason: z.string().min(1).max(1000),
  status: CorrectionStatusSchema,
  resolution: CorrectionResolutionSchema.nullable(),
  /** Set while status is CONFLICT: the value Excel holds now. */
  conflictExcelValue: CorrectionValueSchema,
  /** Reason given when the correction was withdrawn or the conflict resolved. */
  resolutionReason: z.string().nullable(),
  createdBy: UserRefSchema,
  createdAt: IsoDateTimeSchema,
  resolvedBy: UserRefSchema.nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
});

/** What a row carries about its corrections (the full record is at `.../corrections`). */
export const RowCorrectionSchema = z.object({
  id: IdSchema,
  field: z.string(),
  excelValue: CorrectionValueSchema,
  correctedValue: CorrectionValueSchema,
  status: CorrectionStatusSchema,
});

/** POST .../submittals/{id}/corrections. Author and time come from the session, never from the body. */
export const CreateCorrectionSchema = z.strictObject({
  field: z.string().min(1).max(60),
  /** Typed by the field's kind (date `YYYY-MM-DD`, integer, text); `null` clears the value. */
  value: CorrectionValueSchema,
  reason: z.string().trim().min(10).max(MAX_LONG_TEXT),
});

/** POST .../corrections/{id}/withdraw */
export const WithdrawCorrectionSchema = z.strictObject({
  reason: z.string().trim().min(10).max(MAX_LONG_TEXT),
});

/** POST .../corrections/{id}/resolve (a conflict). */
export const ResolveCorrectionSchema = z.strictObject({
  decision: z.enum(['KEEP_CORRECTION', 'ACCEPT_EXCEL']),
  reason: z.string().trim().max(1000).optional(),
});

export const CorrectionPageSchema = pageOf(CorrectionSchema);

const correctionFilters = {
  status: z.array(CorrectionStatusSchema).max(MAX_FILTER_VALUES).optional(),
  logType: LogTypeSchema.optional(),
  field: z.string().max(60).optional(),
};

/** GET .../corrections (project audit trail); `?status=CONFLICT` is the Technical Manager's review list. */
export const CorrectionListQuerySchema = z.strictObject({ ...correctionFilters, ...PageParamsSchema.shape });

/** GET /portfolio/corrections: the same list across the active projects the caller may see; `projectIds` narrows. */
export const PortfolioCorrectionQuerySchema = z.strictObject({
  ...correctionFilters,
  projectIds: IdListSchema.optional(),
  ...PageParamsSchema.shape,
});

/**
 * GET /projects/{projectId}/exports/corrections (ADR-0031): every matching correction of ONE project, without paging; the
 * period as whole months (`fromMonth` / `toMonth`, both or none) matches the month the correction was made, in the
 * business time zone (BUSINESS_TIME_ZONE).
 */
export const CorrectionExportQuerySchema = z
  .strictObject({ ...correctionFilters, ...exportPeriodFields })
  .superRefine(checkExportPeriod);

const CORRECTION_SHAPE: QueryShape = {
  listKeys: ['status', 'projectIds'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

export const correctionQueryToParams = (q: CorrectionListQuery | PortfolioCorrectionQuery | CorrectionExportQuery) =>
  queryToParams(q, CORRECTION_SHAPE);
export const correctionQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, CORRECTION_SHAPE, CorrectionListQuerySchema);
export const portfolioCorrectionQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, CORRECTION_SHAPE, PortfolioCorrectionQuerySchema);
export const correctionExportQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, CORRECTION_SHAPE, CorrectionExportQuerySchema);

export type CorrectionValue = z.infer<typeof CorrectionValueSchema>;
export type CorrectionStatus = z.infer<typeof CorrectionStatusSchema>;
export type CorrectionResolution = z.infer<typeof CorrectionResolutionSchema>;
export type RowIdentity = z.infer<typeof RowIdentitySchema>;
export type Correction = z.infer<typeof CorrectionSchema>;
export type RowCorrection = z.infer<typeof RowCorrectionSchema>;
export type CreateCorrection = z.infer<typeof CreateCorrectionSchema>;
export type WithdrawCorrection = z.infer<typeof WithdrawCorrectionSchema>;
export type ResolveCorrection = z.infer<typeof ResolveCorrectionSchema>;
export type CorrectionPage = z.infer<typeof CorrectionPageSchema>;
export type CorrectionListQuery = z.infer<typeof CorrectionListQuerySchema>;
export type PortfolioCorrectionQuery = z.infer<typeof PortfolioCorrectionQuerySchema>;
export type CorrectionExportQuery = z.infer<typeof CorrectionExportQuerySchema>;
