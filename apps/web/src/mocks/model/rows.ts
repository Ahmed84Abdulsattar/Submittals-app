import type {
  AbSubmittal,
  MsSubmittal,
  RowCorrection,
  SdSubmittal,
  Submittal,
} from '@innovo/contracts';
import {
  type SubmittalRowData,
  applyCorrections,
  evaluateRows,
  isInEffect,
  refKeyOf,
  rowsAsAt,
  type EffectiveRow,
  type EvaluatedRow,
  type IsoDate,
  type ProjectSettings,
} from '@innovo/domain';
import type { StoredCorrection, StoredFile, StoredRow } from '../stored';
import { toDomainCorrection } from '../stored';
import { settingsOf, type ProjectData } from './project-data';

/** A stored row with its effective values (corrections applied) and every calculated column. */
export interface RowView {
  readonly stored: StoredRow;
  readonly effective: EffectiveRow;
  readonly ev: EvaluatedRow;
  /** Corrections in effect for this row (ACTIVE or CONFLICT). */
  readonly inEffect: StoredCorrection[];
  /** D39: revisions of the row's Ref. (what GET .../revisions lists: soft-removed rows left out), at least 1. */
  readonly revisionCount: number;
}

type Group = 'active' | 'retired' | 'removed';

function groupOf(row: StoredRow): Group {
  if (row.removedAt !== null) return 'removed';
  return row.data.retired ? 'retired' : 'active';
}

function evaluateGroup(
  rows: StoredRow[],
  data: ProjectData,
  settings: ProjectSettings,
  today: IsoDate,
): RowView[] {
  return viewsOf(rows, effectiveOf(rows, data), data, settings, today);
}

function effectiveOf(rows: StoredRow[], data: ProjectData): EffectiveRow[] {
  const domain = data.corrections.map(toDomainCorrection);
  return rows.map((r) => applyCorrections(r.data, r.rowKey, domain));
}

function viewsOf(rows: StoredRow[], effective: EffectiveRow[], data: ProjectData, settings: ProjectSettings, today: IsoDate): RowView[] {
  const evaluated = evaluateRows(
    effective.map((e) => e.row),
    settings,
    today,
  );
  return rows.flatMap((stored, i) => {
    const eff = effective[i];
    const ev = evaluated[i];
    if (eff === undefined || ev === undefined) return [];
    const inEffect = data.corrections.filter((c) => c.rowKey === stored.rowKey && isInEffect(c));
    return [{ stored, effective: eff, ev, inEffect, revisionCount: 1 }];
  });
}

/**
 * Every row of the project with effective values and calculated columns. Active, retired legacy and soft-removed
 * rows are evaluated apart, so a retired or removed revision never makes a live row look superseded (L/S/X compares
 * revisions inside one group). Same order as the stored rows.
 */
export function viewRows(data: ProjectData, today: IsoDate): RowView[] {
  const settings = settingsOf(data.project);
  const groups: Record<Group, StoredRow[]> = { active: [], retired: [], removed: [] };
  for (const row of data.rows) groups[groupOf(row)].push(row);
  const views = (Object.keys(groups) as Group[]).flatMap((g) =>
    evaluateGroup(groups[g], data, settings, today),
  );
  const order = new Map(data.rows.map((r, i) => [r.id, i]));
  const counts = revisionCounts(data.rows);
  return views
    .map((v) => ({ ...v, revisionCount: Math.max(1, counts.get(revisionKey(v.stored)) ?? 0) }))
    .sort((a, b) => (order.get(a.stored.id) ?? 0) - (order.get(b.stored.id) ?? 0));
}

/** The live rows as the log stood at the end of `day` (`rowsAsAt`): what a closed month keeps. */
export function viewRowsAsAt(data: ProjectData, day: IsoDate): RowView[] {
  const live = data.rows.filter((row) => groupOf(row) === 'active');
  const effective = effectiveOf(live, data);
  const past = rowsAsAt(effective.map((e) => e.row), day);
  const present = live.flatMap((stored, i) => {
    const [eff, row] = [effective[i], past[i]];
    return eff === undefined || row === undefined || row === null ? [] : [{ stored, effective: { ...eff, row } }];
  });
  const counts = revisionCounts(data.rows);
  return viewsOf(present.map((p) => p.stored), present.map((p) => p.effective), data, settingsOf(data.project), day)
    .map((v) => ({ ...v, revisionCount: Math.max(1, counts.get(revisionKey(v.stored)) ?? 0) }));
}

const revisionKey = (row: StoredRow): string =>
  `${row.data.logType}|${refKeyOf(row.data.submittalRef)}`;

/** Revisions per Ref. of the whole project (same log type; live and retired rows, soft-removed left out). */
function revisionCounts(rows: readonly StoredRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.removedAt !== null) continue;
    counts.set(revisionKey(row), (counts.get(revisionKey(row)) ?? 0) + 1);
  }
  return counts;
}

/** Rows that count in KPIs and snapshots: not retired, not removed from the file. */
export const isLive = (view: RowView): boolean =>
  view.stored.removedAt === null && !view.stored.data.retired;

const rowCorrection = (c: StoredCorrection): RowCorrection => ({
  id: c.id,
  field: c.field,
  excelValue: c.excelValue,
  correctedValue: c.correctedValue,
  status: c.status,
});

const sourceRefOf = (
  stored: StoredRow,
  row: SubmittalRowData,
  files: ReadonlyMap<string, StoredFile>,
) => ({
  fileId: stored.fileId,
  fileName: files.get(stored.fileId)?.fileName ?? 'unknown',
  sheet: stored.sheet,
  rowNumber: Math.max(1, row.sourceRow ?? 1),
});

/** The calculated columns of a row. */
const statusOf = (ev: EvaluatedRow, row: SubmittalRowData, description: string | null) => ({
  revisionState: ev.revisionState,
  status: ev.status,
  statusDescription: description,
  submissionDelayDays: ev.submissionDelay,
  daysUnderReview: ev.daysUnderReview,
  reviewPeriodDays: ev.reviewPeriod,
  dueDate: ev.dueDate,
  overdueDays: ev.overdueDays,
  overdueSource: row.overdueSource,
});

function coreOf(view: RowView, settings: ProjectSettings, files: ReadonlyMap<string, StoredFile>) {
  const { stored, effective, ev } = view;
  const row = effective.row;
  const definition = settings.statusCodes.find((s) => s.code === ev.status);
  return {
    id: stored.id,
    projectId: stored.projectId,
    submittalRef: row.submittalRef,
    rev: row.rev,
    folderLink: row.folderLink,
    discipline: ev.classification.discipline,
    subcontractor: row.subcontractor,
    subconTransmittalNo: row.subconTransmittalNo,
    workflowRef: row.workflowRef,
    plannedSubmissionDate: row.plannedSubmissionDate,
    dateSubmitted: row.dateSubmitted,
    dateReturned: row.dateReturned,
    consultantCode: row.consultantCode,
    remarks: row.remarks,
    ...statusOf(ev, row, definition?.description ?? null),
    customFields: { ...row.customFields },
    source: row.source,
    sourceRef: sourceRefOf(stored, row, files),
    warnings: [...stored.warnings],
    removedFromSource: stored.removedAt !== null,
    retired: row.retired,
    retiredAt: stored.retiredAt,
    corrections: view.inEffect.map(rowCorrection),
    correctedInApp: view.inEffect.length > 0,
    acceptedWithMissingData: (stored.missingFields?.length ?? 0) > 0,
    revisionCount: view.revisionCount,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    drawings: row.drawings.map((d) => ({ ...d })),
  };
}

/** Shop Drawing template rows: SD and As Built (same columns, D41). */
function sdOf(
  view: RowView,
  core: ReturnType<typeof coreOf>,
  logType: 'SD' | 'AB',
): SdSubmittal | AbSubmittal {
  const row = view.effective.row;
  return {
    ...core,
    logType,
    category: view.ev.classification.category,
    location1: row.location1,
    location2: row.location2,
    location3: row.location3,
    title: row.title,
    drawingNo: row.drawingNo,
    drawingTitle: row.drawingTitle,
    sheetCount: row.sheetCount,
    clearCopy: row.clearCopy,
    bbs: row.bbs,
    clearCopyFlag: view.ev.clearCopyReminder,
  };
}

function msOf(
  view: RowView,
  core: ReturnType<typeof coreOf>,
  settings: ProjectSettings,
): MsSubmittal {
  const row = view.effective.row;
  const definition = settings.statusCodes.find((s) => s.code === view.ev.status);
  return {
    ...core,
    logType: 'MS',
    category: view.ev.classification.category,
    group: view.ev.classification.group,
    materialItem: row.materialItem,
    materialDescription: row.materialDescription,
    manufacturer: row.manufacturer,
    dateReceivedFromSubcon: row.dateReceivedFromSubcon,
    consultantResponseRef: row.consultantResponseRef,
    nextAction: definition?.nextAction ?? null,
    sampleRequired: row.sampleRequired,
    sampleRef: row.sampleRef,
    sustainabilityReview: row.sustainabilityReview,
    transmittalToSubcon: row.transmittalToSubcon,
    dateSentToSubcon: row.dateSentToSubcon,
  };
}

/** View -> contract Submittal (SD, MS or AB). */
export function presentSubmittal(
  view: RowView,
  settings: ProjectSettings,
  files: ReadonlyMap<string, StoredFile>,
): Submittal {
  const core = coreOf(view, settings, files);
  const { logType } = view.effective.row;
  return logType === 'MS' ? msOf(view, core, settings) : sdOf(view, core, logType);
}

export const filesById = (files: readonly StoredFile[]): Map<string, StoredFile> =>
  new Map(files.map((f) => [f.id, f]));
