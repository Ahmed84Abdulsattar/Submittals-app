import { z } from 'zod';
import { LogTypeSchema } from './enums';
import { IdSchema, IsoDateSchema, IsoDateTimeSchema, IsoMonthSchema, MAX_LONG_TEXT } from './common';
import { IssueTypeSchema } from './issue';
import { KpiTilesSchema } from './kpi';
import { SnapshotTriggerSchema } from './snapshot';

/**
 * The written month-end report of one project and month (ADR-0010 A4): what an admin writes, the issues raised or
 * closed in the month that name the project, and a checklist. DRAFT: figures live, text editable, seen by admins only.
 * FROZEN: text, issues and checklist are copies that never change; a later text change makes a new version with a reason.
 * The figures themselves are the snapshots of the month (`/projects/{projectId}/snapshots/{month}`).
 */

export const MAX_REPORT_TEXT = MAX_LONG_TEXT;
const ReportPartSchema = z.string().trim().max(MAX_REPORT_TEXT);

export const MonthReportTextSchema = z.strictObject({
  /** The technical issues of the month and how they were solved. */
  technicalIssues: ReportPartSchema,
  actionsTaken: ReportPartSchema,
  impactNotes: ReportPartSchema,
});

/** An issue of the month as the report shows it (a copy once frozen). */
export const MonthReportIssueSchema = z.object({
  id: IdSchema,
  type: IssueTypeSchema,
  title: z.string(),
  category: z.string().nullable(),
  raisedOn: IsoDateSchema,
  closedOn: IsoDateSchema.nullable(),
  resolution: z.string().nullable(),
  actionsTaken: z.string().nullable(),
});

export const MonthCheckSchema = z.object({
  id: z.enum(['FILE_SAVED_AFTER_MONTH_END', 'NO_CONFLICTS', 'ROWS_REVIEWED', 'REPORT_WRITTEN']),
  /** False is a warning; it never blocks confirming. */
  ok: z.boolean(),
  logType: LogTypeSchema.nullable(),
  count: z.number().int().min(0).nullable(),
});

/** One figure of the month next to the same figure of the closed month before it. */
export const MonthFigureSchema = z.object({
  id: z.enum(['TOTAL', 'APPROVED', 'UNDER_REVIEW', 'REVISE_OR_REJECTED', 'OVERDUE', 'LATE_VS_PLAN', 'APPROVAL_RATE']),
  /** Counts; APPROVAL_RATE is a fraction 0..1 and null when there was nothing to rate. */
  before: z.number().nullable(),
  now: z.number().nullable(),
  change: z.number().nullable(),
});

export const MonthChangeSchema = z.object({
  /** The newest closed month before this one: not always the month right before it. */
  previousMonth: IsoMonthSchema,
  figures: z.array(MonthFigureSchema),
});

/** One log of the month: its newest closed version, or (still open) the figures it would be frozen with now. */
export const MonthReportLogSchema = z.object({
  logType: LogTypeSchema,
  closedVersion: z.number().int().min(1).nullable(),
  /** Live figures as of the last day of the month. Null once closed (read the snapshot) and while the month runs. */
  tiles: KpiTilesSchema.nullable(),
  /** Against the closed month before it; null when no earlier month of this log is closed, and while the month runs. */
  change: MonthChangeSchema.nullable(),
});

const PersonSchema = z.object({ id: IdSchema, name: z.string() });

/** One frozen version of the written report (append-only). */
export const MonthReportVersionSchema = z.object({
  version: z.number().int().min(1),
  trigger: SnapshotTriggerSchema,
  reason: z.string().nullable(),
  frozenAt: IsoDateTimeSchema,
  /** Null when the system froze it (AUTO). */
  frozenBy: PersonSchema.nullable(),
});

export const MonthReportSchema = z.object({
  project: z.object({ id: IdSchema, code: z.string(), name: z.string() }),
  month: IsoMonthSchema,
  state: z.enum(['DRAFT', 'FROZEN']),
  text: MonthReportTextSchema,
  issues: z.array(MonthReportIssueSchema),
  checklist: z.array(MonthCheckSchema),
  /** The logs of the project with data for the month. */
  logs: z.array(MonthReportLogSchema),
  /** The day a draft is frozen automatically; null for a frozen month and for a month that ended before its draft. */
  autoFreezeOn: IsoDateSchema.nullable(),
  /** Newest first; empty for a draft and for a month closed before written reports existed. */
  versions: z.array(MonthReportVersionSchema),
});

/** PUT /projects/{projectId}/month-reports/{month}: the whole text. `reason` is required once the month is frozen. */
export const SaveMonthReportSchema = z.strictObject({
  text: MonthReportTextSchema,
  reason: z.string().trim().min(10).max(MAX_LONG_TEXT).optional(),
});

export type MonthReportText = z.infer<typeof MonthReportTextSchema>;
export type MonthReportIssue = z.infer<typeof MonthReportIssueSchema>;
export type MonthFigure = z.infer<typeof MonthFigureSchema>;
export type MonthChange = z.infer<typeof MonthChangeSchema>;
export type MonthReportLog = z.infer<typeof MonthReportLogSchema>;
export type MonthCheck = z.infer<typeof MonthCheckSchema>;
export type MonthReportVersion = z.infer<typeof MonthReportVersionSchema>;
export type MonthReport = z.infer<typeof MonthReportSchema>;
export type SaveMonthReport = z.infer<typeof SaveMonthReportSchema>;
