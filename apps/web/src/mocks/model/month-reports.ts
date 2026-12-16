import type {
  LogType,
  MonthReport,
  MonthReportIssue,
  MonthReportLog,
  MonthReportText,
  MonthReportVersion,
  SnapshotTrigger,
} from '@innovo/contracts';
import {
  EMPTY_REPORT_TEXT,
  autoFreezeDateOf,
  draftTiles,
  draftMonthOf,
  isAutoFreezeDue,
  issuesOfMonth,
  monthReadiness,
  type IsoMonth,
} from '@innovo/domain';
import { userRef } from '../auth';
import type { HandlerContext } from '../context';
import type { StoredMonthReport, StoredProject, StoredUser } from '../stored';
import { changeSincePreviousMonth } from './month-change';
import { loadProjectData, type ProjectData } from './project-data';
import { closeMonth, closedVersionsOf, logTypesOf, monthStatuses, snapshotInput, versionsOf } from './snapshots';

/** The written month-end report in the mock (ADR-0010 A4), with the rules of @innovo/domain, as the API. */

type ReportLog = Pick<MonthReportLog, 'logType' | 'closedVersion'>;
type FrozenVersion = StoredMonthReport['versions'][number];
type Contents = Pick<MonthReport, 'text' | 'issues' | 'checklist'>;

const newDraft = (month: IsoMonth): StoredMonthReport => ({
  month,
  text: { ...EMPTY_REPORT_TEXT },
  autoFreezeOn: null,
  versions: [],
});

async function storedReport(ctx: HandlerContext, projectId: string, month: IsoMonth): Promise<StoredMonthReport> {
  return (await ctx.db.all(projectId, 'monthReports')).find((r) => r.month === month) ?? newDraft(month);
}

async function saveReport(ctx: HandlerContext, projectId: string, report: StoredMonthReport): Promise<void> {
  const others = (await ctx.db.all(projectId, 'monthReports')).filter((r) => r.month !== report.month);
  await ctx.db.save(projectId, 'monthReports', [...others, report]);
}

/** The logs the report is about: closed ones, and open ones with data up to that month. */
async function reportLogs(ctx: HandlerContext, data: ProjectData, month: IsoMonth): Promise<ReportLog[]> {
  const snapshots = await ctx.db.all(data.project.id, 'snapshots');
  const closed = closedVersionsOf(snapshots, month);
  const listed = (logType: LogType) =>
    monthStatuses(data, snapshots, ctx.today(), logType).some((m) => m.month === month);
  return logTypesOf(data)
    .filter((lt) => closed[lt] !== undefined || listed(lt))
    .map((logType) => ({ logType, closedVersion: closed[logType] ?? null }));
}

async function projectIssues(ctx: HandlerContext, projectId: string): Promise<MonthReportIssue[]> {
  return (await ctx.db.issues())
    .filter((i) => i.projectIds.includes(projectId))
    .map(({ id, type, title, category, resolution, actionsTaken, issuedAt, createdAt, closedAt }) => ({
      id,
      type,
      title,
      category,
      resolution,
      actionsTaken,
      raisedOn: issuedAt ?? createdAt.slice(0, 10),
      closedOn: closedAt?.slice(0, 10) ?? null,
    }));
}

async function contentsOf(
  ctx: HandlerContext,
  data: ProjectData,
  logs: readonly ReportLog[],
  month: IsoMonth,
  text: MonthReportText,
): Promise<Contents> {
  const projectId = data.project.id;
  const pending = (await ctx.db.all(projectId, 'reviewRows')).filter((r) => r.decision === 'PENDING');
  const fileOf = (lt: LogType) => data.files.find((f) => f.logType === lt && f.status === 'ACTIVE');
  const checklist = monthReadiness({
    month,
    logs: logs.map(({ logType }) => ({ logType, savedOn: fileOf(logType)?.lastModified?.slice(0, 10) ?? null })),
    openConflicts: data.corrections.filter((c) => c.status === 'CONFLICT').length,
    rowsToReview: pending.length,
    text,
  });
  return { text, issues: issuesOfMonth(await projectIssues(ctx, projectId), month), checklist: checklist.map((c) => ({ ...c })) };
}

/** An open log shows what confirming would freeze; a closed one has its figures in the snapshot. */
async function withFigures(ctx: HandlerContext, data: ProjectData, logs: readonly ReportLog[], month: IsoMonth): Promise<MonthReportLog[]> {
  const snapshots = await ctx.db.all(data.project.id, 'snapshots');
  const input = { ...snapshotInput(data), month, today: ctx.today() };
  return logs.map((log) => {
    const tiles = log.closedVersion === null ? draftTiles({ ...input, logType: log.logType }) : null;
    return { ...log, tiles, change: changeSincePreviousMonth(snapshots, { logType: log.logType, month, tiles }) };
  });
}

const versionOf = ({ version, trigger, reason, frozenAt, frozenBy }: FrozenVersion): MonthReportVersion => ({
  version,
  trigger,
  reason,
  frozenAt,
  frozenBy,
});

/** The report of a month, or null when it is still a draft and the caller may not see drafts. */
export async function monthReport(
  ctx: HandlerContext,
  project: StoredProject,
  month: IsoMonth,
  canClose: boolean,
): Promise<MonthReport | null> {
  const data = await loadProjectData(ctx.db, project);
  const [stored, logs] = await Promise.all([storedReport(ctx, project.id, month), reportLogs(ctx, data, month)]);
  const { id, code, name } = project;
  const shown = await withFigures(ctx, data, logs, month);
  const head = { project: { id, code, name }, month, logs: shown, versions: stored.versions.map(versionOf) };
  const newest = stored.versions[0];
  const closed = logs.every((l) => l.closedVersion !== null);
  if (newest !== undefined && (closed || !canClose)) {
    const { text, issues, checklist } = newest;
    return { ...head, state: 'FROZEN', text, issues, checklist, autoFreezeOn: null };
  }
  if (logs.length > 0 && closed)
    return { ...head, state: 'FROZEN', text: { ...EMPTY_REPORT_TEXT }, issues: [], checklist: [], autoFreezeOn: null };
  if (!canClose) return null;
  return { ...head, ...(await contentsOf(ctx, data, logs, month, stored.text)), state: 'DRAFT', autoFreezeOn: newest === undefined ? stored.autoFreezeOn : null };
}

export interface SaveTextRequest {
  readonly user: StoredUser;
  readonly project: StoredProject;
  readonly month: IsoMonth;
  readonly text: MonthReportText;
  readonly reason: string | null;
}

/** Saves the text of a draft; on a frozen month also adds a version with the reason (checked by the caller). */
export async function saveReportText(ctx: HandlerContext, req: SaveTextRequest, frozen: boolean): Promise<void> {
  const { project, month, text } = req;
  const stored = await storedReport(ctx, project.id, month);
  if (!frozen) return saveReport(ctx, project.id, { ...stored, text });
  const data = await loadProjectData(ctx.db, project);
  const last = stored.versions[0] ?? (await contentsOf(ctx, data, await reportLogs(ctx, data, month), month, text));
  const written = Object.values(text).some((part) => part.trim() !== '');
  const version: FrozenVersion = {
    version: (stored.versions[0]?.version ?? 0) + 1,
    trigger: 'RECLOSE',
    reason: req.reason,
    frozenAt: ctx.nowIso(),
    frozenBy: userRef(req.user),
    text,
    issues: last.issues,
    checklist: last.checklist.map((c) => (c.id === 'REPORT_WRITTEN' ? { ...c, ok: written } : c)),
  };
  return saveReport(ctx, project.id, { ...stored, text, versions: [version, ...stored.versions] });
}

export interface FreezeRequest {
  /** Null: the system freezes (AUTO). */
  readonly user: StoredUser | null;
  readonly project: StoredProject;
  readonly month: IsoMonth;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  readonly logTypes?: readonly LogType[] | undefined;
}

/** Closes the month's logs; once none is open, the written report is frozen with them. */
export async function freezeMonth(ctx: HandlerContext, req: FreezeRequest) {
  const { project, month, trigger, reason } = req;
  const data = await loadProjectData(ctx.db, project);
  const existing = await ctx.db.all(project.id, 'snapshots');
  const added = closeMonth({ ctx, user: req.user, data, existing, month, trigger, reason, logTypes: req.logTypes });
  await ctx.db.save(project.id, 'snapshots', [...existing, ...added]);
  const logs = await reportLogs(ctx, data, month);
  if (logs.every((l) => l.closedVersion !== null)) {
    const stored = await storedReport(ctx, project.id, month);
    const contents = await contentsOf(ctx, data, logs, month, stored.text);
    const version: FrozenVersion = {
      ...contents,
      version: (stored.versions[0]?.version ?? 0) + 1,
      trigger,
      reason,
      frozenAt: ctx.nowIso(),
      frozenBy: req.user === null ? null : userRef(req.user),
    };
    await saveReport(ctx, project.id, { ...stored, versions: [version, ...stored.versions] });
  }
  return versionsOf(added);
}

/** What the month-end job does in the backend; the mock has no scheduler, so it runs when the months are listed. */
export async function runMonthEnd(ctx: HandlerContext, projects: readonly StoredProject[]): Promise<void> {
  const ended = draftMonthOf(ctx.today());
  for (const project of projects) {
    const open = (await ctx.db.all(project.id, 'monthReports')).filter((r) => r.autoFreezeOn !== null).map((r) => r.month);
    for (const month of new Set([...open, ...(ended === null ? [] : [ended])])) await runProjectMonth(ctx, project, month);
  }
}

async function runProjectMonth(ctx: HandlerContext, project: StoredProject, month: IsoMonth): Promise<void> {
  const today = ctx.today();
  const logs = await reportLogs(ctx, await loadProjectData(ctx.db, project), month);
  const stored = await storedReport(ctx, project.id, month);
  if (stored.versions.length > 0 || !logs.some((l) => l.closedVersion === null)) return;
  if (stored.autoFreezeOn === null) await saveReport(ctx, project.id, { ...stored, autoFreezeOn: autoFreezeDateOf(today) });
  else if (isAutoFreezeDue(stored.autoFreezeOn, today))
    await freezeMonth(ctx, { user: null, project, month, trigger: 'AUTO', reason: null });
}

/** Automatic freeze dates of the open drafts, by `projectId:month`. */
export async function openDraftDates(ctx: HandlerContext, projects: readonly StoredProject[]): Promise<Map<string, string>> {
  const dates = new Map<string, string>();
  for (const { id } of projects)
    for (const r of await ctx.db.all(id, 'monthReports'))
      if (r.autoFreezeOn !== null && r.versions.length === 0) dates.set(`${id}:${r.month}`, r.autoFreezeOn);
  return dates;
}
