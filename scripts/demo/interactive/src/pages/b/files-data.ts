/**
 * Read and write helpers of the Files area over the shared store: files with their newest run, rows held for review
 * (D33) and their decisions (an accepted row joins the project's rows, so the figures follow). Counts here are plain tallies of records (how many files, how many rows to review),
 * never a KPI.
 */
import type { LogType, SubmittalRowData } from '@innovo/domain';
import type { DemoFile, DemoProject, DemoReviewRow, DemoRow } from '../../core/data';
import { store } from '../../core/store';
import { countOf, displayStatus, runOf } from './common';
import { usualName } from './import-sample';

export type Decision = DemoReviewRow['decision'];

export interface FileLine {
  readonly project: DemoProject;
  readonly file: DemoFile;
  readonly status: string;
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
  readonly skipped: number;
  readonly toReview: number;
  /** When the file arrived (uploadedAt, else the run start, else the file's last save). */
  readonly at: string;
}

export interface ReviewLine {
  readonly project: DemoProject;
  readonly row: DemoReviewRow;
}

export const reviewRowsOf = (p: DemoProject): readonly DemoReviewRow[] => p.reviewRows;

/** Review rows only matter while their file is in use or waiting (a replaced file's rows were read again later). */
function reviewMatters(status: string): boolean {
  return status === 'IN_USE' || status === 'WAITING';
}

export function fileLine(project: DemoProject, file: DemoFile): FileLine {
  const run = runOf(project, file.id);
  const status = displayStatus(project, file);
  const toReview = reviewMatters(status)
    ? reviewRowsOf(project).filter((r) => r.fileId === file.id && r.decision === 'PENDING').length
    : 0;
  return {
    project, file, status,
    added: countOf(run, 'new'), changed: countOf(run, 'changed'), removed: countOf(run, 'removed'), skipped: countOf(run, 'skipped'),
    toReview,
    at: file.uploadedAt ?? run?.startedAt ?? file.lastModified,
  };
}

/** Every file of every project (pending projects included: admins see them), newest first. */
export function allFiles(): FileLine[] {
  return store.data.projects
    .flatMap((p) => p.files.map((f) => fileLine(p, f)))
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function findFile(fileId: string): FileLine | null {
  for (const p of store.data.projects) {
    const f = p.files.find((x) => x.id === fileId);
    if (f) return fileLine(p, f);
  }
  return null;
}

/** Rows held for review whose file is still in use or waiting; `fileId` narrows to one file, `projectId` to one project. */
export function reviewLines(o: { readonly fileId?: string; readonly projectId?: string } = {}): ReviewLine[] {
  return store.data.projects
    .filter((p) => o.projectId === undefined || p.id === o.projectId)
    .flatMap((p) => {
      const live = new Set(p.files.filter((f) => reviewMatters(displayStatus(p, f))).map((f) => f.id));
      return reviewRowsOf(p)
        .filter((r) => live.has(r.fileId) && (o.fileId === undefined || r.fileId === o.fileId))
        .map((row) => ({ project: p, row }));
    });
}

export const pendingCount = (o: { readonly fileId?: string; readonly projectId?: string } = {}): number =>
  reviewLines(o).filter((l) => l.row.decision === 'PENDING').length;

const acceptedRowId = (r: DemoReviewRow): string => `review:${r.id}`;

/**
 * The register row of an accepted held row. The sample has no other values of that Excel row, so it takes the shape
 * of the first row of the same log and blanks what is missing, the consultant code and the return: it counts as not
 * submitted or under review, like a row accepted with missing data.
 */
function acceptedRow(p: DemoProject, r: DemoReviewRow): DemoRow | null {
  const base = p.rows.find((x) => x.data.logType === r.logType);
  if (base === undefined) return null;
  const gone = r.missing.join(' ').toLowerCase();
  const data: SubmittalRowData = {
    ...base.data,
    submittalRef: r.ref,
    subcontractor: usualName(r.logType, base.data.subcontractor),
    rev: r.rev ?? 0,
    category: gone.includes('category') ? null : base.data.category,
    plannedSubmissionDate: gone.includes('planned') ? null : base.data.plannedSubmissionDate,
    dateSubmitted: gone.includes('submitted') ? null : base.data.dateSubmitted,
    dateReturned: null,
    consultantCode: null,
    overdueDays: 0,
    remarks: 'Accepted from review with missing data',
  };
  return { id: acceptedRowId(r), data, warnings: [], corrected: false, corrections: [] };
}

function setDecision(p: DemoProject, r: DemoReviewRow, decision: Decision): void {
  r.decision = decision;
  r.decidedAt = decision === 'PENDING' ? null : new Date().toISOString();
  r.decidedBy = decision === 'PENDING' ? null : { id: 'admin', name: 'Amira Admin' };
  p.rows = p.rows.filter((x) => x.id !== acceptedRowId(r));
  if (decision !== 'ACCEPTED') return;
  const row = acceptedRow(p, r);
  if (row) p.rows = [...p.rows, row];
}

/**
 * Sets the decision of rows (by project + row id) and, as the app re-reads the file, an accepted row counts at once.
 * Returns the previous decisions so Undo can put them back.
 */
export function decide(lines: readonly ReviewLine[], decision: Decision): Map<string, Decision> {
  const before = new Map<string, Decision>();
  store.update((d) => {
    for (const l of lines) {
      const p = d.projects.find((x) => x.id === l.project.id);
      const r = p?.reviewRows.find((x) => x.id === l.row.id);
      if (p && r) {
        before.set(`${p.id}|${r.id}`, r.decision);
        setDecision(p, r, decision);
      }
    }
  });
  return before;
}

export function restore(before: ReadonlyMap<string, Decision>): void {
  store.update((d) => {
    for (const [key, decision] of before) {
      const [projectId, rowId] = key.split('|');
      const p = d.projects.find((x) => x.id === projectId);
      const r = p?.reviewRows.find((x) => x.id === rowId);
      if (p && r) setDecision(p, r, decision);
    }
  });
}

export const LOG_SHORT: Readonly<Record<LogType, string>> = { SD: 'SD', MS: 'MS', AB: 'AB' };
