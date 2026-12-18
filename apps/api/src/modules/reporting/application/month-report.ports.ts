import type { LogType, MonthCheck, MonthReportIssue, MonthReportText, SnapshotTrigger } from '@innovo/contracts';
import type { IsoDate, IsoMonth } from '@innovo/domain';

/** Ports of the written month-end report (ADR-0010 A4). */

export interface ReportDraft {
  readonly text: MonthReportText;
  /** Null for a month the job never drafted: it waits for an admin. */
  readonly autoFreezeOn: IsoDate | null;
}

/** A frozen report as stored: copies of the text, the issues and the checklist. */
export interface StoredReportVersion {
  readonly version: number;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  readonly text: MonthReportText;
  readonly issues: readonly MonthReportIssue[];
  readonly checklist: readonly MonthCheck[];
  /** ISO. */
  readonly frozenAt: string;
  /** Null when the system froze it. */
  readonly frozenById: string | null;
}

export interface OpenDraft {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly autoFreezeOn: IsoDate;
}

/** Drafts are edited in place; frozen versions are append-only. */
export interface MonthReportStore {
  draft(projectId: string, month: IsoMonth): Promise<ReportDraft | null>;
  /** Keeps `autoFreezeOn`; creates the draft when there is none. */
  saveText(projectId: string, month: IsoMonth, text: MonthReportText, savedById: string): Promise<void>;
  /** Creates the draft (or keeps its text) and sets the date, unless it already has one. */
  startDraft(projectId: string, month: IsoMonth, autoFreezeOn: IsoDate): Promise<void>;
  /** Drafts with an automatic freeze date whose month has no frozen report yet. */
  openDrafts(): Promise<readonly OpenDraft[]>;
  /** Newest first. */
  versions(projectId: string, month: IsoMonth): Promise<readonly StoredReportVersion[]>;
  /** A version that already exists is a MonthAlreadyClosedError. */
  addVersion(projectId: string, month: IsoMonth, version: StoredReportVersion): Promise<void>;
}

/** The issues naming the project, dated in the business time zone. */
export interface ReportIssues {
  ofProject(projectId: string): Promise<readonly MonthReportIssue[]>;
}

export interface ImportState {
  /** Rows of the project's current files still waiting for a review decision. */
  rowsToReview(projectId: string): Promise<number>;
}

/** The calendar day of an instant in the business time zone. */
export interface BusinessDay {
  of(instant: string): IsoDate;
}

/** Snapshots and the written report are frozen in one transaction. */
export interface ReportingUnitOfWork {
  /** Each read sees what is committed by then (a text saved meanwhile is noticed). */
  run<T>(work: () => Promise<T>): Promise<T>;
  /** Every read sees the database as at the first one, whatever others commit meanwhile. */
  runConsistent<T>(work: () => Promise<T>): Promise<T>;
}

export type ReportLog = { readonly logType: LogType; readonly closedVersion: number | null };

export const MONTH_REPORT_STORE = Symbol('REPORTING_MONTH_REPORT_STORE');
export const REPORT_ISSUES = Symbol('REPORTING_REPORT_ISSUES');
export const IMPORT_STATE = Symbol('REPORTING_IMPORT_STATE');
export const BUSINESS_DAY = Symbol('REPORTING_BUSINESS_DAY');
export const REPORTING_UNIT_OF_WORK = Symbol('REPORTING_UNIT_OF_WORK');
