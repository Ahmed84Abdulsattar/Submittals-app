import {
  AttachmentSchema,
  DashboardFigureSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  MonthEndSnapshotSchema,
  MonthReportSchema,
  MonthReportVersionSchema,
  ProjectStatusSchema,
  RoleSchema,
  RowWarningCodeSchema,
  RowWarningSchema,
  SkippedRowSchema,
  SourceFileRefSchema,
  SubmittalChangeSchema,
  SubmittalCommentSchema,
  SubmittalSchema,
  SyncRunSchema,
  UserStatusSchema,
  LegacyLogTypeSchema,
  LogTypeSchema,
  type LogType,
} from '@innovo/contracts';
import {
  isCorrectableField,
  type CorrectableField,
  type Correction as DomainCorrection,
  type SubmittalRowData,
} from '@innovo/domain';
import type { ReferenceLists } from '@innovo/importer';
import { z } from 'zod';
import { StoredProjectImageSchema } from './stored-image';

/** Shapes kept in the browser's IndexedDB. Storage-only: never part of an API answer (the contracts are). */

const text = z.string().nullable();
const date = IsoDateSchema.nullable();
const whole = z.number().int().nullable();
const StatusTextSchema = z.enum(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);

/** Mirror of the domain's SubmittalRowData (checked against it at compile time below). */
export const SubmittalRowDataSchema = z.object({
  logType: LogTypeSchema,
  submittalRef: z.string(),
  rev: z.number().int().min(0),
  folderLink: text,
  category: text,
  materialItem: text,
  sourceDiscipline: text,
  title: text,
  subcontractor: text,
  subconTransmittalNo: text,
  workflowRef: text,
  plannedSubmissionDate: date,
  dateSubmitted: date,
  dateReturned: date,
  consultantCode: z.enum(['A', 'B', 'C', 'D', 'E', 'TR']).nullable(),
  overdueDays: z.number().int(),
  overdueSource: z.enum(['EXCEL', 'CALCULATED']),
  remarks: text,
  location1: text,
  location2: text,
  location3: text,
  drawingNo: text,
  drawingTitle: text,
  sheetCount: whole,
  clearCopy: text,
  bbs: text,
  materialDescription: text,
  manufacturer: text,
  dateReceivedFromSubcon: date,
  consultantResponseRef: text,
  sampleRequired: text,
  sampleRef: text,
  sustainabilityReview: text,
  transmittalToSubcon: text,
  dateSentToSubcon: date,
  customFields: z.record(z.string(), z.union([z.string(), z.number()])),
  source: z.enum(['UNIFIED', 'LEGACY']),
  sourceFileId: text,
  sourceRow: whole,
  drawings: z.array(z.object({ drawingNo: text, title: text, status: StatusTextSchema })),
  retired: z.boolean(),
});

export type StoredRowData = z.infer<typeof SubmittalRowDataSchema>;

/** Domain row to its stored copy (the domain types are readonly, the stored ones are plain JSON). */
export function rowData(row: SubmittalRowData): StoredRowData {
  return {
    ...row,
    customFields: { ...row.customFields },
    drawings: row.drawings.map((d) => ({ ...d })),
  };
}

/** The importer's ReferenceLists as a plain stored copy. */
export function listsData(lists: ReferenceLists): StoredProject['lists'] {
  return {
    categories: lists.categories.map((c) => ({ ...c })),
    materialItems: lists.materialItems.map((m) => ({ ...m })),
    disciplines: lists.disciplines.map((d) => ({ ...d })),
    locations: {
      location1: [...lists.locations.location1],
      location2: [...lists.locations.location2],
      location3: [...lists.locations.location3],
    },
    statuses: lists.statuses.map((x) => ({ ...x })),
    latestSuperseded: [...lists.latestSuperseded],
    yesNo: [...lists.yesNo],
    sustainability: [...lists.sustainability],
    levelCodes: [...lists.levelCodes],
  };
}

/** A row as stored: the Excel values (corrections are separate) plus identity and sync bookkeeping. */
export const StoredRowSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  /** `rowKeyOf` / `assignRowKeys`: the upsert identity (ADR-0007 section 7). */
  rowKey: z.string(),
  /** The source file the row was last read from. */
  fileId: IdSchema,
  data: SubmittalRowDataSchema,
  warnings: z.array(RowWarningCodeSchema),
  /** Sheet name of the source file (for the row's source reference). */
  sheet: z.string(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  /** Set when the row disappeared from its file (soft removal). */
  removedAt: IsoDateTimeSchema.nullable(),
  /** Set when a legacy row was retired by the switch to the unified file. */
  retiredAt: IsoDateTimeSchema.nullable(),
  /** D33: the gaps of a row an admin accepted from review; the register flags it "accepted with missing data". */
  missingFields: z.array(z.string()).optional(),
});

const UserRefSchema = z.object({ id: IdSchema, name: z.string() });

const CorrectableFieldSchema = z.custom<CorrectableField>(
  (value) =>
    typeof value === 'string' &&
    (isCorrectableField('SD', value) || isCorrectableField('MS', value)),
);
const FieldValueSchema = z.union([z.string(), z.number()]).nullable();

/** The domain's Correction plus what the API shows around it. */
export const StoredCorrectionSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  submittalId: IdSchema,
  rowKey: z.string(),
  logType: LogTypeSchema,
  submittalRef: z.string(),
  rev: z.number().int(),
  field: CorrectableFieldSchema,
  excelValue: FieldValueSchema,
  correctedValue: FieldValueSchema,
  reason: z.string(),
  createdBy: UserRefSchema,
  createdAt: IsoDateTimeSchema,
  status: z.enum(['ACTIVE', 'CONFLICT', 'RESOLVED', 'WITHDRAWN']),
  conflictExcelValue: FieldValueSchema,
  resolution: z.enum(['AUTO_MATCHED', 'ACCEPT_EXCEL']).nullable(),
  resolutionReason: text,
  resolvedBy: UserRefSchema.nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
});

export type StoredCorrection = z.infer<typeof StoredCorrectionSchema>;

/** The domain view of a stored correction (what the rules take). */
export function toDomainCorrection(c: StoredCorrection): DomainCorrection {
  return {
    id: c.id,
    rowKey: c.rowKey,
    field: c.field,
    excelValue: c.excelValue,
    correctedValue: c.correctedValue,
    reason: c.reason,
    correctedBy: c.createdBy.id,
    correctedAt: c.createdAt,
    status: c.status,
    conflictExcelValue: c.conflictExcelValue,
    resolution: c.resolution,
  };
}

/** A source file as stored: the contract's reference plus the content hash (idempotent re-upload). */
const StoredDashboardValuesSchema = z.record(DashboardFigureSchema, z.number().nullable());

export const StoredFileSchema = SourceFileRefSchema.extend({
  contentHash: z.string(),
  /** Legacy re-upload: the file this one replaces. */
  replacesFileId: IdSchema.nullable().optional(),
  /** Who uploaded it (null = SharePoint / the system) and when it arrived. Absent in data written before D32. */
  uploadedBy: UserRefSchema.nullable().optional(),
  uploadedAt: IsoDateTimeSchema.optional(),
  /** ADR-0027: the Excel's own totals and the app's for this file. Absent in older data. */
  dashboardFigures: z
    .object({ excel: StoredDashboardValuesSchema, app: StoredDashboardValuesSchema })
    .nullable()
    .optional(),
});

/**
 * A row held for review (D33), with the admin's decision. Written when a file is read; a later file's row with the same
 * key (Ref + Rev + fingerprint of the values) inherits the decision.
 */
export const StoredReviewRowSchema = z.object({
  id: IdSchema,
  fileId: IdSchema,
  logType: LogTypeSchema,
  sheet: z.string(),
  rowNumber: z.number().int().min(1),
  ref: z.string(),
  rev: z.number().int().nullable(),
  missing: z.array(z.string()),
  /** `reviewKeyOfRow` of the importer: Ref (lower case) | Rev | fingerprint. */
  key: z.string(),
  decision: z.enum(['PENDING', 'ACCEPTED', 'REJECTED']),
  decidedBy: UserRefSchema.nullable(),
  decidedAt: IsoDateTimeSchema.nullable(),
});

/** A frozen month-end version: the contract's snapshot plus its frozen register rows (L rows as shown). */
export const StoredSnapshotSchema = z.object({
  snapshot: MonthEndSnapshotSchema,
  rows: z.array(SubmittalSchema),
  /** The effective L rows as frozen, for the portfolio sums. */
  frozen: z.array(SubmittalRowDataSchema),
});

/** The written month-end report of one month: the draft text, and every frozen version (newest first). */
export const StoredMonthReportSchema = MonthReportSchema.pick({ month: true, text: true, autoFreezeOn: true }).extend({
  versions: z.array(
    MonthReportVersionSchema.extend(MonthReportSchema.pick({ text: true, issues: true, checklist: true }).shape),
  ),
});

export const StoredCommentSchema = SubmittalCommentSchema.extend({ projectId: IdSchema });
export const StoredAttachmentSchema = AttachmentSchema.extend({ projectId: IdSchema });

const strings = z.array(z.string());

/** The Lists sheet of the last applied unified file (the importer's ReferenceLists). */
export const ProjectListsSchema = z.object({
  categories: z.array(
    z.object({
      name: z.string(),
      group: z.string(),
      groupCode: z.string(),
      defaultDiscipline: z.string(),
    }),
  ),
  materialItems: z.array(z.object({ name: z.string(), category: z.string() })),
  disciplines: z.array(z.object({ code: z.string(), name: z.string() })),
  locations: z.object({ location1: strings, location2: strings, location3: strings }),
  statuses: z.array(
    z.object({ code: z.string(), description: z.string(), nextAction: z.string() }),
  ),
  latestSuperseded: strings,
  yesNo: strings,
  sustainability: strings,
  levelCodes: strings,
});

/** Project record; the lists come from the Lists sheet of the last applied unified file. */
export const StoredProjectSchema = z.object({
  id: IdSchema,
  code: z.string(),
  name: z.string(),
  client: text,
  consultant: text,
  mainContractor: text,
  status: ProjectStatusSchema,
  memberIds: z.array(IdSchema),
  reviewDaysRev0: z.number().int().min(1),
  reviewDaysResubmission: z.number().int().min(1),
  rejectionTarget: z.number().min(0).max(1),
  /** Absent in stores written before the setting existed = the default. */
  excelAgeWarningDays: z.number().int().min(1).optional(),
  lastSyncedAt: IsoDateTimeSchema.nullable(),
  lists: ProjectListsSchema,
  /** The project photo (D43); absent in stores written before photos existed = none. */
  image: StoredProjectImageSchema.nullable().optional(),
});

export const StoredUserSchema = z.object({
  id: IdSchema,
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
  status: UserStatusSchema,
  mustChangePassword: z.boolean(),
  /** `salt:sha256` of the password; never the password itself (ADR-0013). */
  passwordHash: z.string(),
});

/** The project's saved legacy column mapping (D23), one per log type: field -> header text. */
export const StoredLegacyMappingSchema = z.object({
  id: IdSchema,
  logType: LegacyLogTypeSchema,
  sheet: z.string(),
  headerRow: z.number().int().min(1),
  columns: z.record(z.string(), z.string()),
  savedAt: IsoDateTimeSchema,
});

/** An upload that waits for the admin's mapping (its bytes are a blob under `legacy-upload:<id>`). */
export const StoredLegacyUploadSchema = z.object({
  id: IdSchema,
  fileName: z.string(),
  logType: LegacyLogTypeSchema,
  replacesFileId: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});

/** What a sync changed in a stored row (ADR-0024). */
export const StoredSubmittalChangeSchema = SubmittalChangeSchema.omit({ rev: true }).extend({ submittalId: IdSchema });

/**
 * Every project-scoped collection. The key always carries the project id, so scoping cannot be forgotten.
 * Issues and lessons learned are company-wide (D46) and live outside these (`MockDb.issues`, `MockDb.lessons`).
 */
export const COLLECTIONS = {
  rows: StoredRowSchema,
  files: StoredFileSchema,
  runs: SyncRunSchema,
  warnings: RowWarningSchema,
  skipped: SkippedRowSchema,
  corrections: StoredCorrectionSchema,
  changes: StoredSubmittalChangeSchema,
  comments: StoredCommentSchema,
  attachments: StoredAttachmentSchema,
  legacyMappings: StoredLegacyMappingSchema,
  legacyUploads: StoredLegacyUploadSchema,
  snapshots: StoredSnapshotSchema,
  monthReports: StoredMonthReportSchema,
  reviewRows: StoredReviewRowSchema,
} as const;

export type StoredSubmittalChange = z.infer<typeof StoredSubmittalChangeSchema>;
export type StoredReviewRow = z.infer<typeof StoredReviewRowSchema>;
export type StoredAttachment = z.infer<typeof StoredAttachmentSchema>;
export type StoredRow = z.infer<typeof StoredRowSchema>;
export type StoredFile = z.infer<typeof StoredFileSchema>;
export type StoredProject = z.infer<typeof StoredProjectSchema>;
export type StoredUser = z.infer<typeof StoredUserSchema>;
export type StoredMonthReport = z.infer<typeof StoredMonthReportSchema>;
export type StoredSnapshot = z.infer<typeof StoredSnapshotSchema>;
export type CollectionName = keyof typeof COLLECTIONS;
export type Row<N extends CollectionName> = z.infer<(typeof COLLECTIONS)[N]>;
export type { LogType };
