import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, listOf } from './common';
import { LogTypeSchema } from './enums';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

export const MappingProfileKindSchema = z.enum(['UNIFIED', 'LEGACY']);

export const MappingFieldSchema = z.object({
  /** Canonical field name (`submittalRef`, `dateSubmitted`...). */
  field: z.string(),
  /** Canonical header text in the template. */
  header: z.string(),
  required: z.boolean(),
  aliases: z.array(z.string()),
  /** `input` is typed by the engineer; `calculated` is a formula column (recomputed, except Overdue Days). */
  kind: z.enum(['input', 'calculated']),
});

/** A mapping profile is data: where the importer finds the header, fields and project cells (ADR-0007). Read-only. */
export const MappingProfileSchema = z.object({
  /** e.g. `unified-sd`, `legacy-i128-sd-v1`. */
  id: IdSchema,
  kind: MappingProfileKindSchema,
  templateVersion: z.string(),
  logType: LogTypeSchema,
  name: z.string(),
  sheet: z.string(),
  /** Legacy profiles carry their project code (old logs have no Project Code cell). */
  projectCode: z.string().nullable(),
  headerRow: z.number().int().min(1),
  firstDataRow: z.number().int().min(1),
  /** Field name to cell reference (`projectCode` -> `C4`). Empty for legacy profiles. */
  projectCells: z.record(z.string(), z.string()),
  fields: z.array(MappingFieldSchema),
  createdAt: IsoDateTimeSchema,
});

export const MappingProfileListSchema = listOf(MappingProfileSchema);

/** GET /mapping-profiles?kind=LEGACY&projectId=... */
export const MappingProfileQuerySchema = z.strictObject({
  kind: MappingProfileKindSchema.optional(),
  projectId: IdSchema.optional(),
  logType: LogTypeSchema.optional(),
});

const MAPPING_SHAPE: QueryShape = { listKeys: [], numberKeys: [], sortKey: 'sort' };

export const mappingQueryToParams = (q: MappingProfileQuery) => queryToParams(q, MAPPING_SHAPE);
export const mappingQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, MAPPING_SHAPE, MappingProfileQuerySchema);

export type MappingProfileKind = z.infer<typeof MappingProfileKindSchema>;
export type MappingField = z.infer<typeof MappingFieldSchema>;
export type MappingProfile = z.infer<typeof MappingProfileSchema>;
export type MappingProfileList = z.infer<typeof MappingProfileListSchema>;
export type MappingProfileQuery = z.infer<typeof MappingProfileQuerySchema>;
