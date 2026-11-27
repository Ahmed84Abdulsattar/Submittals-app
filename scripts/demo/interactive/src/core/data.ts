/**
 * The sample data: exported at build time from the web app's own mock seed (data/export-seed.ts) and inlined by
 * build.mjs as the virtual module `virtual:seed`. Shapes follow apps/web/src/mocks/stored.ts and @innovo/contracts.
 */
import type { LogType, ProjectSettings, SubmittalRowData } from '@innovo/domain';
import seed from 'virtual:seed';

export type ProjectStatus = 'ACTIVE' | 'PENDING' | 'ARCHIVED';
export type IssueStatus = 'OPEN' | 'CLOSED' | 'REOPENED';
export type Role = 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER';

export interface DemoCorrection {
  readonly field: string;
  readonly excelValue: string | number | null;
  readonly correctedValue: string | number | null;
  readonly reason: string;
  readonly status: string;
}

export interface DemoRow {
  readonly id: string;
  /** Effective values (Technical Manager corrections applied). */
  readonly data: SubmittalRowData;
  readonly warnings: readonly string[];
  readonly corrected: boolean;
  readonly corrections: readonly DemoCorrection[];
}

export interface DemoFile {
  readonly id: string;
  readonly fileName: string;
  readonly logType: LogType;
  status: string;
  readonly origin: string;
  readonly source: string;
  readonly path: string;
  readonly templateVersion: string | null;
  readonly lastModified: string;
  readonly uploadedAt: string | null;
}

export interface DemoRun {
  readonly id: string;
  readonly trigger: string;
  readonly fileId: string;
  readonly logType: LogType;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly status: string;
  readonly counts: Readonly<Record<string, number | Record<string, number>>>;
  readonly createdProject: boolean;
}

/** A row held for review when its file was read (D33): missing required data, waits for an admin decision. */
export interface DemoReviewRow {
  readonly id: string;
  readonly fileId: string;
  readonly logType: LogType;
  readonly sheet: string;
  readonly rowNumber: number;
  readonly ref: string;
  readonly rev: number | null;
  readonly missing: readonly string[];
  readonly key: string;
  decision: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  decidedBy: { readonly id: string; readonly name: string } | null;
  decidedAt: string | null;
}

/**
 * A project. Change rows / files / runs / reviewRows by ASSIGNING NEW ARRAYS inside store.update (never push or splice
 * in place): the KPI and register caches are keyed on the array identity.
 */
export interface DemoProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly client: string | null;
  readonly consultant: string | null;
  readonly mainContractor: string | null;
  status: ProjectStatus;
  rejectionTarget: number;
  readonly reviewDays: { readonly rev0: number; readonly resubmission: number };
  readonly settings: ProjectSettings;
  readonly lastSyncedAt: string | null;
  files: readonly DemoFile[];
  runs: readonly DemoRun[];
  readonly closedMonths: readonly string[];
  rows: readonly DemoRow[];
  reviewRows: readonly DemoReviewRow[];
  /** A photo the user added in the demo (data: URL); null = the generated sample image (or the rings). */
  photo: string | null;
}

export interface DemoIssue {
  id: string;
  type: 'CONCERN' | 'IMPACT';
  title: string;
  buildingCodes: string[];
  status: IssueStatus;
  issuedAt: string | null;
  actionBy: string | null;
  targetDate: string | null;
  suggestion: string | null;
  letterReference: string | null;
  eiNo: string | null;
  risk: string | null;
  affectedActivities: string | null;
  originator: string | null;
}

export interface DemoLesson {
  id: string;
  title: string;
  date: string;
  description: string;
  recommendation: string;
  author: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
}

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'DISABLED';
  projectIds: string[];
}

export interface DemoData {
  readonly reportDate: string;
  readonly generatedFrom: string;
  readonly projects: DemoProject[];
  readonly issues: DemoIssue[];
  readonly lessons: DemoLesson[];
  readonly users: DemoUser[];
}

/** A deep copy, so a "Reset sample data" can always go back to the original. */
export const freshData = (): DemoData => JSON.parse(JSON.stringify(seed)) as DemoData;

/** Bump when the stored shape changes: older saved edits are then ignored. */
export const DATA_VERSION = 2;

/** The report date of the sample data ("today" of every rule). */
export const REPORT_DATE: string = (seed as DemoData).reportDate;
