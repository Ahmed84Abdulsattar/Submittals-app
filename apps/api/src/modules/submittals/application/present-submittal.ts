import {
  RowWarningCodeSchema,
  type AbSubmittal,
  type MsSubmittal,
  type RowCorrection,
  type SdSubmittal,
  type Submittal,
} from '@innovo/contracts';
import { usesShopDrawingTemplate, type ProjectSettings, type SubmittalRowData } from '@innovo/domain';
import type { RevisionCounter } from '../domain/revision-count';
import type { RowView } from '../domain/row-model';

type Core = ReturnType<typeof coreOf>;

/** Stored warning codes the contract knows (an unknown code from an older sync is left out, never a 500). */
const knownWarnings = (codes: readonly string[]) =>
  codes.flatMap((code) => {
    const parsed = RowWarningCodeSchema.safeParse(code);
    return parsed.success ? [parsed.data] : [];
  });

const rowCorrection = (c: RowView['inEffect'][number]): RowCorrection => ({
  id: c.id,
  field: c.field,
  excelValue: c.excelValue,
  correctedValue: c.correctedValue,
  status: c.status,
});

function sourceRefOf(view: RowView, row: SubmittalRowData) {
  return {
    fileId: view.stored.sourceFile.id,
    fileName: view.stored.sourceFile.name,
    sheet: view.stored.sheet,
    rowNumber: Math.max(1, row.sourceRow ?? 1),
  };
}

/** The calculated columns of a row: they come from @innovo/domain (`view.ev`), never from the UI or SQL. */
function calculatedColumns(view: RowView, settings: ProjectSettings) {
  const { ev } = view;
  const definition = settings.statusCodes.find((s) => s.code === ev.status);
  return {
    discipline: ev.classification.discipline,
    revisionState: ev.revisionState,
    status: ev.status,
    statusDescription: definition?.description ?? null,
    submissionDelayDays: ev.submissionDelay,
    daysUnderReview: ev.daysUnderReview,
    reviewPeriodDays: ev.reviewPeriod,
    dueDate: ev.dueDate,
    overdueDays: ev.overdueDays,
    overdueSource: view.effective.row.overdueSource,
  };
}

/** What is known about the row's place in its file and its lifecycle. */
function provenance(view: RowView) {
  const { stored } = view;
  const row = view.effective.row;
  return {
    customFields: { ...row.customFields },
    source: row.source,
    sourceRef: sourceRefOf(view, row),
    warnings: knownWarnings(stored.warnings),
    ...(stored.acceptedWithMissingData === true ? { acceptedWithMissingData: true } : {}),
    removedFromSource: stored.removedAt !== null,
    retired: stored.retiredAt !== null || row.retired,
    retiredAt: stored.retiredAt,
    corrections: view.inEffect.map(rowCorrection),
    correctedInApp: view.inEffect.length > 0,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    drawings: row.drawings.map((d) => ({ ...d })),
  };
}

/** The columns shared by both log types (effective values, corrections applied). */
function coreOf(view: RowView, settings: ProjectSettings) {
  const row = view.effective.row;
  return {
    id: view.stored.id,
    projectId: view.stored.projectId,
    submittalRef: row.submittalRef,
    rev: row.rev,
    folderLink: row.folderLink,
    subcontractor: row.subcontractor,
    subconTransmittalNo: row.subconTransmittalNo,
    workflowRef: row.workflowRef,
    plannedSubmissionDate: row.plannedSubmissionDate,
    dateSubmitted: row.dateSubmitted,
    dateReturned: row.dateReturned,
    consultantCode: row.consultantCode,
    remarks: row.remarks,
    ...calculatedColumns(view, settings),
    ...provenance(view),
  };
}

/** Shop Drawing template rows: SD and As Built share the columns (D41, ADR-0015); only the log type differs. */
function drawingLogOf(view: RowView, core: Core): SdSubmittal | AbSubmittal {
  const row = view.effective.row;
  const fields = {
    ...core,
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
  return row.logType === 'AB' ? { ...fields, logType: 'AB' } : { ...fields, logType: 'SD' };
}

function msOf(view: RowView, core: Core, settings: ProjectSettings): MsSubmittal {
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

/**
 * A row view as the contract `Submittal` (SD, MS or AB), with effective values and the corrections in effect. `revisions` counts
 * the revisions of the row's Ref. (D39): build it over the whole project or the whole Ref., never over a page.
 */
export function presentSubmittal(view: RowView, settings: ProjectSettings, revisions: RevisionCounter): Submittal {
  const core = { ...coreOf(view, settings), revisionCount: revisions(view.effective.row) };
  return usesShopDrawingTemplate(view.effective.row.logType)
    ? drawingLogOf(view, core)
    : msOf(view, core, settings);
}
