/**
 * The bundled "sample Excel file" of the Import demo: a new version of one project's Shop Drawing log. Planning it
 * says what the file contains (the manifest); applying it does what a real import does to the shared store: the new
 * file is In use, the previous one Replaced, its rows added or changed, held rows carried over. No file is parsed.
 */
import { subcontractorKey, type ConsultantCode, type LogType, type SubmittalRowData } from '@innovo/domain';
import type { DemoFile, DemoProject, DemoReviewRow, DemoRow, DemoRun } from '../../core/data';
import { activeProjects, subcontractors } from '../../core/kpi';
import { newId, store } from '../../core/store';

export const SAMPLE_FILE_NAME = 'i125 - Shop Drawing Log.xlsx';

export interface ImportPlan {
  readonly project: DemoProject;
  readonly logType: LogType;
  readonly fileName: string;
  readonly sheets: readonly { readonly name: string; readonly used: boolean; readonly rows: number }[];
  readonly toAdd: readonly SubmittalRowData[];
  /** Existing rows (by id) that the file returns with a consultant code. */
  readonly toChange: readonly { readonly id: string; readonly data: SubmittalRowData }[];
  readonly held: readonly Omit<DemoReviewRow, 'id' | 'fileId'>[];
  readonly rowsRead: number;
}

const ADD = 6;
/** What the consultant returned on the new rows: under review, approved, approved as noted, revise, not submitted. */
const CODES: readonly (ConsultantCode | null)[] = [null, 'A', 'B', null, 'C', null];
const SUBMITTED: readonly (string | null)[] = ['2026-10-06', '2026-09-22', '2026-09-29', '2026-10-13', '2026-09-15', null];
const RETURNED: readonly (string | null)[] = [null, '2026-10-05', '2026-10-12', null, '2026-09-28', null];

/** A subcontractor's usual spelling, so sample rows never change how a name is shown. */
export function usualName(logType: LogType, name: string | null): string | null {
  if (name === null) return null;
  const key = subcontractorKey(name);
  return subcontractors({ projectId: null, logType }).find((x) => x.key === key)?.name ?? name;
}

function targetProject(): DemoProject | null {
  const all = activeProjects().filter((p) => p.rows.some((r) => r.data.logType === 'SD'));
  return all.find((p) => p.code === 'i125') ?? all[0] ?? null;
}

/** Next free numbers after the project's highest "<prefix>-NNNN" Ref. of the log. */
function nextRefs(p: DemoProject, logType: LogType, n: number): string[] {
  const refs = p.rows.filter((r) => r.data.logType === logType).map((r) => r.data.submittalRef);
  const sample = refs[0] ?? `${p.code}-${logType}-GEN-0000`;
  const prefix = sample.replace(/\d+$/, '');
  const used = refs.filter((r) => r.startsWith(prefix)).map((r) => Number(r.slice(prefix.length)) || 0);
  const start = Math.max(0, ...used) + 1;
  return Array.from({ length: n }, (_, i) => `${prefix}${String(start + i).padStart(4, '0')}`);
}

export function planSampleImport(fileName = SAMPLE_FILE_NAME): ImportPlan | null {
  const p = targetProject();
  if (p === null) return null;
  const logType: LogType = 'SD';
  const templates = p.rows.filter((r) => r.data.logType === logType);
  const refs = nextRefs(p, logType, ADD + 1);
  const toAdd = refs.slice(0, ADD).map((ref, i): SubmittalRowData => {
    const base = templates[i % templates.length]?.data as SubmittalRowData;
    const subcontractor = usualName(logType, base.subcontractor);
    return {
      ...base, submittalRef: ref, subcontractor, rev: 0, consultantCode: CODES[i] ?? null, dateSubmitted: SUBMITTED[i] ?? null,
      dateReturned: RETURNED[i] ?? null, plannedSubmissionDate: SUBMITTED[i] ?? '2026-11-02', overdueDays: 0, remarks: null,
    };
  });
  const open = templates.filter((r) => r.data.consultantCode === null && r.data.dateSubmitted !== null && r.data.dateReturned === null).slice(0, 2);
  const toChange = open.map((r) => ({ id: r.id, data: { ...r.data, consultantCode: 'B' as const, dateReturned: '2026-10-16', overdueDays: 0 } }));
  const held = [{ logType, sheet: 'SD Log', rowNumber: templates.length + ADD + 6, ref: refs[ADD] ?? 'NEW', rev: 0, missing: ['Category'], key: `${(refs[ADD] ?? 'new').toLowerCase()}|0|sample`, decision: 'PENDING' as const, decidedBy: null, decidedAt: null }];
  const rowsRead = templates.length + ADD + held.length;
  return {
    project: p, logType, fileName, toAdd, toChange, held, rowsRead,
    sheets: [{ name: 'SD Log', used: true, rows: rowsRead }, { name: 'Lists', used: false, rows: 48 }, { name: 'Dashboard', used: false, rows: 36 }],
  };
}

/**
 * The sample's "today" is its report date: an upload is stamped on that day, 5 minutes after the newest file, so
 * it is the newest everywhere (Recent files, Excel last saved) without leaving the sample's calendar.
 */
function uploadTime(): string {
  const times = store.data.projects.flatMap((p) => p.files.map((f) => f.uploadedAt ?? f.lastModified)).sort();
  const latest = Date.parse(times.at(-1) ?? `${store.data.reportDate}T09:00:00.000Z`);
  return new Date(latest + 5 * 60_000).toISOString();
}

/** Applies the plan to the store (arrays are replaced, never mutated in place, so cached figures refresh). */
export function applySampleImport(plan: ImportPlan): { fileId: string; projectId: string } {
  const now = uploadTime();
  const fileId = newId('file');
  store.update((d) => {
    const p = d.projects.find((x) => x.id === plan.project.id);
    if (p === undefined) return;
    const previous = p.files.filter((f) => f.logType === plan.logType && f.status === 'ACTIVE').map((f) => f.id);
    const file: DemoFile = {
      id: fileId, fileName: plan.fileName, logType: plan.logType, status: 'ACTIVE', origin: 'UPLOAD', source: 'UNIFIED',
      path: `upload/${plan.fileName}`, templateVersion: 'v1', lastModified: now, uploadedAt: now,
    };
    const run: DemoRun = {
      id: newId('run'), trigger: 'UPLOAD', fileId, logType: plan.logType, startedAt: now, finishedAt: now, status: 'SUCCEEDED',
      createdProject: false,
      counts: { rows: plan.rowsRead - plan.held.length, new: plan.toAdd.length, changed: plan.toChange.length, unchanged: plan.rowsRead - plan.toAdd.length - plan.toChange.length - plan.held.length, removed: 0, warnings: 0, skipped: 0, correctionsResolved: 0, correctionsInConflict: 0, mepExcluded: 0, normalisedStatuses: 0, skippedByReason: {} },
    };
    const changed = new Map(plan.toChange.map((c) => [c.id, c.data]));
    const added: DemoRow[] = plan.toAdd.map((data) => ({ id: newId('row'), data, warnings: [], corrected: false, corrections: [] }));
    p.rows = [...p.rows.map((r) => (changed.has(r.id) ? { ...r, data: changed.get(r.id) as SubmittalRowData } : r)), ...added];
    p.files = [...p.files.map((f) => (previous.includes(f.id) ? { ...f, status: 'SUPERSEDED' } : f)), file];
    p.runs = [...p.runs, run];
    // The same rows in the new version keep their decision (the app matches them by Ref, Rev and values).
    const carried = p.reviewRows.map((r) => (previous.includes(r.fileId) ? { ...r, fileId } : r));
    const fresh = plan.held.map((r) => ({ ...r, id: newId('rr'), fileId }));
    p.reviewRows = [...carried, ...fresh];
  });
  return { fileId, projectId: plan.project.id };
}
