import { randomUUID } from 'node:crypto';
import type { LogType, Submittal } from '@innovo/contracts';
import {
  applyCorrections,
  evaluateRows,
  rowsAsAt,
  type EvaluatedRow,
  type IsoDate,
  type ProjectSettings,
} from '@innovo/domain';
import type { ProjectRows } from './ports';

const STAMP = '2026-10-01T00:00:00.000Z';

/** The columns every log type has. */
function core(projectId: string, e: EvaluatedRow, n: number) {
  const r = e.row;
  return {
    id: randomUUID(),
    projectId,
    submittalRef: r.submittalRef,
    rev: r.rev,
    folderLink: null,
    discipline: e.classification.discipline,
    subcontractor: r.subcontractor,
    subconTransmittalNo: null,
    workflowRef: null,
    plannedSubmissionDate: r.plannedSubmissionDate,
    dateSubmitted: r.dateSubmitted,
    dateReturned: r.dateReturned,
    consultantCode: r.consultantCode,
    remarks: r.remarks,
    revisionState: e.revisionState,
    status: e.status,
    statusDescription: null,
    submissionDelayDays: e.submissionDelay,
    daysUnderReview: e.daysUnderReview,
    reviewPeriodDays: e.reviewPeriod,
    dueDate: e.dueDate,
    overdueDays: e.overdueDays,
    overdueSource: r.overdueSource,
    customFields: {},
    source: r.source,
    sourceRef: { fileId: 'file-1', fileName: 'ms.xlsx', sheet: 'MS Log', rowNumber: n + 1 },
    warnings: [],
    removedFromSource: false,
    retired: false,
    retiredAt: null,
    corrections: [],
    correctedInApp: false,
    createdAt: STAMP,
    updatedAt: STAMP,
    drawings: [],
  };
}

/** One evaluated Material row as a contract Submittal (enough for the frozen register and the exports). */
function toMaterial(projectId: string, e: EvaluatedRow, n: number): Submittal {
  const r = e.row;
  return {
    ...core(projectId, e, n),
    logType: 'MS',
    category: e.classification.category,
    group: e.classification.group,

    materialItem: r.materialItem,
    materialDescription: r.materialDescription,
    manufacturer: r.manufacturer,
    dateReceivedFromSubcon: null,
    consultantResponseRef: null,
    nextAction: null,
    sampleRequired: null,
    sampleRef: null,
    sustainabilityReview: null,
    transmittalToSubcon: null,
    dateSentToSubcon: null,
  };
}

/** Test double of what `submittals` presents: live latest rows of a log type, effective, evaluated for `asOf`. */
export function presentLatest(
  projectId: string,
  data: ProjectRows,
  settings: ProjectSettings,
  logType: LogType,
  asOf: IsoDate,
): Submittal[] {
  const live = data.rows.filter((r) => !r.retired);
  const effective = live.map((r) => applyCorrections(r, r.rowKey, data.corrections).row);
  const past = rowsAsAt(effective, asOf).filter((row) => row !== null);
  return evaluateRows(past, settings, asOf)
    .filter((e) => e.row.logType === logType && e.revisionState === 'L')
    .map((e, n) => toMaterial(projectId, e, n));
}
