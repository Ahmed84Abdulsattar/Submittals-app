import {
  CONSULTANT_CODES,
  type ConsultantCode,
  type CustomFieldValue,
  type LegacyDrawing,
  type Status,
  type SubmittalRowData,
} from '@innovo/domain';
import type { Prisma } from '../../../database';
import type { SubmittalRow as DbRow } from '../../../database/generated/client';
import type { StoredRow } from '../domain/row-model';
import type { FileRecord } from '../domain/sync-plan';

/**
 * Columns no read needs: `search_text` is no longer filled (the register searches the mapped values); dropped in the next release, about a fifth
 * of a row's bytes. Every read of `submittal_rows` omits it (D52).
 */
export const ROW_OMIT = { searchText: true } as const;
/** A row as every read loads it. */
export type LoadedRow = Omit<DbRow, keyof typeof ROW_OMIT>;
/** A row with the file it came from (what every read of `submittal_rows` selects). */
export type DbRowWithFile = LoadedRow & { sourceFile: { id: string; fileName: string } };
export const WITH_FILE = { sourceFile: { select: { id: true, fileName: true } } } as const;

const isoDate = (d: Date | null): string | null => (d === null ? null : d.toISOString().slice(0, 10));
const dbDate = (iso: string | null): Date | null => (iso === null ? null : new Date(`${iso}T00:00:00.000Z`));

function consultantCode(value: string | null): ConsultantCode | null {
  return (CONSULTANT_CODES as readonly string[]).includes(value ?? '') ? (value as ConsultantCode) : null;
}

function customFields(value: Prisma.JsonValue): Record<string, CustomFieldValue> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const fields: Record<string, CustomFieldValue> = {};
  for (const [key, v] of Object.entries(value))
    if (typeof v === 'string' || typeof v === 'number') fields[key] = v;
  return fields;
}

function drawings(value: Prisma.JsonValue): LegacyDrawing[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const text = (v: Prisma.JsonValue | undefined): string | null => (typeof v === 'string' ? v : null);
    return [{ drawingNo: text(item['drawingNo']), title: text(item['title']), status: (text(item['status']) ?? 'UR') as Status }];
  });
}

/** Columns both logs have. */
function sharedData(row: LoadedRow) {
  return {
    logType: row.logType,
    submittalRef: row.submittalRef,
    rev: row.rev,
    folderLink: row.folderLink,
    category: row.category,
    sourceDiscipline: row.sourceDiscipline,
    subcontractor: row.subcontractor,
    subconTransmittalNo: row.subconTransmittalNo,
    workflowRef: row.workflowRef,
    plannedSubmissionDate: isoDate(row.plannedSubmissionDate),
    dateSubmitted: isoDate(row.dateSubmitted),
    dateReturned: isoDate(row.dateReturned),
    consultantCode: consultantCode(row.consultantCode),
    overdueDays: row.overdueDays ?? 0,
    overdueSource: row.overdueSource,
    remarks: row.remarks,
  };
}

/** Shop Drawing columns (null on Material rows). */
function sdData(row: LoadedRow) {
  return {
    title: row.title,
    location1: row.location1,
    location2: row.location2,
    location3: row.location3,
    drawingNo: row.drawingNo,
    drawingTitle: row.drawingTitle,
    sheetCount: row.sheetCount,
    clearCopy: row.clearCopy,
    bbs: row.bbs,
  };
}

/** Material Submittal columns (null on Shop Drawing rows). */
function msData(row: LoadedRow) {
  return {
    materialItem: row.materialItem,
    materialDescription: row.materialDescription,
    manufacturer: row.manufacturer,
    dateReceivedFromSubcon: isoDate(row.dateReceivedFromSubcon),
    consultantResponseRef: row.consultantResponseRef,
    sampleRequired: row.sampleRequired,
    sampleRef: row.sampleRef,
    sustainabilityReview: row.sustainabilityReview,
    transmittalToSubcon: row.transmittalToSubcon,
    dateSentToSubcon: isoDate(row.dateSentToSubcon),
  };
}

/** The Excel values of a stored row as the domain's `SubmittalRowData`. */
export function toRowData(row: LoadedRow): SubmittalRowData {
  return {
    ...sharedData(row),
    ...sdData(row),
    ...msData(row),
    customFields: customFields(row.customFields),
    source: row.source,
    sourceFileId: row.sourceFileId,
    sourceRow: row.rowNumber,
    drawings: drawings(row.drawings),
    retired: row.retiredAt !== null,
  };
}

export function toStoredRow(row: DbRowWithFile): StoredRow {
  return {
    id: row.id,
    projectId: row.projectId,
    rowKey: row.rowKey,
    data: toRowData(row),
    sourceFile: { id: row.sourceFile.id, name: row.sourceFile.fileName },
    sheet: row.sheet,
    warnings: row.warnings,
    acceptedWithMissingData: row.acceptedWithMissingData,
    readModel: {
      revisionState: row.revisionState,
      status: row.status,
      discipline: row.discipline,
      groupName: row.groupName,
    },
    removedAt: row.removedAt === null ? null : row.removedAt.toISOString(),
    retiredAt: row.retiredAt === null ? null : row.retiredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** `dup_seq` of a key: the occurrence the importer appended for a duplicated Ref.+Rev. (`...|date|n`), else 0. */
export function dupSeqOf(rowKey: string): number {
  const parts = rowKey.split('|');
  return parts.length >= 6 ? Number(parts[5]) || 0 : 0;
}

function sharedColumns(record: FileRecord) {
  const d = record.data;
  return {
    source: d.source,
    sheet: record.sheet,
    rowNumber: Math.max(1, d.sourceRow ?? 1),
    submittalRef: d.submittalRef,
    rev: d.rev,
    dupSeq: dupSeqOf(record.rowKey),
    folderLink: d.folderLink,
    subcontractor: d.subcontractor,
    subconTransmittalNo: d.subconTransmittalNo,
    workflowRef: d.workflowRef,
    plannedSubmissionDate: dbDate(d.plannedSubmissionDate),
    dateSubmitted: dbDate(d.dateSubmitted),
    dateReturned: dbDate(d.dateReturned),
    consultantCode: d.consultantCode,
    remarks: d.remarks,
    overdueDays: d.overdueDays,
    overdueSource: d.overdueSource,
    category: d.category,
    sourceDiscipline: d.sourceDiscipline,
    customFields: { ...d.customFields } as Prisma.InputJsonObject,
    drawings: d.drawings.map((x) => ({ ...x })) as Prisma.InputJsonArray,
    warnings: [...record.warnings],
    acceptedWithMissingData: (record.missingFields?.length ?? 0) > 0,
    missingFields: [...(record.missingFields ?? [])],
  };
}

function sdColumns(d: SubmittalRowData) {
  return {
    location1: d.location1,
    location2: d.location2,
    location3: d.location3,
    title: d.title,
    drawingNo: d.drawingNo,
    drawingTitle: d.drawingTitle,
    sheetCount: d.sheetCount,
    clearCopy: d.clearCopy,
    bbs: d.bbs,
  };
}

function msColumns(d: SubmittalRowData) {
  return {
    materialItem: d.materialItem,
    materialDescription: d.materialDescription,
    manufacturer: d.manufacturer,
    dateReceivedFromSubcon: dbDate(d.dateReceivedFromSubcon),
    consultantResponseRef: d.consultantResponseRef,
    sampleRequired: d.sampleRequired,
    sampleRef: d.sampleRef,
    sustainabilityReview: d.sustainabilityReview,
    transmittalToSubcon: d.transmittalToSubcon,
    dateSentToSubcon: dbDate(d.dateSentToSubcon),
  };
}

/** The Excel values of a record as columns (shared by insert and update). */
export function toColumns(record: FileRecord) {
  return { ...sharedColumns(record), ...sdColumns(record.data), ...msColumns(record.data) };
}
