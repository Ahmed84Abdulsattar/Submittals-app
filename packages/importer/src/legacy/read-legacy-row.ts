import { classificationOf, normaliseConsultantCode, type RowWarning, type SubmittalRowData } from '@innovo/domain';
import { cellText } from '../cells';
import type { Cell } from '../sheet-reader';
import { unknownDisciplineMessage, type Disciplines } from '../unified/disciplines';
import { BUILTIN_LISTS } from '../unified/lists';
import type { SkippedRow } from '../unified/types';
import { parseDate, parseInteger, parseRevision, parseText, parseYesNo, type Parsed } from '../unified/values';
import { mapLegacyCategory, OMITTED_MEP } from './category-map';
import type { LegacyField, LegacyProfile } from './legacy-types';
import { buildLocations } from './locations';
import { isMepDiscipline, isTerminatedState, normaliseDiscipline } from './normalise';

export interface LegacyEnv {
  readonly profile: LegacyProfile;
  /** Zero-based column indexes per field (several = first non-empty). */
  readonly columns: ReadonlyMap<LegacyField, readonly number[]>;
  readonly date1904: boolean;
  readonly sourceFileId: string;
  /** Canonical disciplines with variants (ADR-0017): the legacy synonyms' output is resolved against them. */
  readonly disciplines: Disciplines;
}

export type LegacyRowResult =
  | { readonly kind: 'ignored' }
  | { readonly kind: 'skipped'; readonly skip: SkippedRow }
  | { readonly kind: 'row'; readonly data: SubmittalRowData; readonly warnings: RowWarning[] }
  /** D33: the row has a Ref but lacks another mandatory value (Date Submitted): held for review, read as written. */
  | { readonly kind: 'review'; readonly data: SubmittalRowData; readonly warnings: RowWarning[]; readonly missing: readonly string[] };

/** Cell access and warning collection for one source row. */
class RowReader {
  readonly warnings: RowWarning[] = [];

  constructor(readonly env: LegacyEnv, readonly cells: readonly Cell[], readonly row: number) {}

  cell(field: LegacyField): Cell {
    for (const column of this.env.columns.get(field) ?? []) {
      const cell = this.cells[column] ?? null;
      if (cellText(cell) !== null) return cell;
    }
    return null;
  }

  text(field: LegacyField, keepLines = false): string | null {
    const parsed = parseText(this.cell(field), keepLines);
    return parsed.kind === 'value' ? parsed.value : null;
  }

  warn(code: RowWarning['code'], field: string, message: string): void {
    this.warnings.push({ row: this.row, code, field, message });
  }

  /** Parsed value; an unusable cell becomes null, with a warning when `code` is given. */
  value<T>(parsed: Parsed<T>, field: string, code: RowWarning['code'] | null): T | null {
    if (parsed.kind === 'value') return parsed.value;
    if (parsed.kind !== 'blank' && code !== null) {
      this.warn(code, field, parsed.kind === 'invalid' ? parsed.reason : `formula error ${parsed.error}`);
    }
    return null;
  }

  /** Date; `warns` false for dates the legacy fixture does not validate (received-from-subcon). */
  date(field: LegacyField, warns = true): string | null {
    const parsed = parseDate(this.cell(field), { date1904: this.env.date1904, twoDigitYears: true });
    return this.value(parsed, field, warns ? 'INVALID_DATE' : null);
  }

  /** Rev.: blank or unreadable -> 0 with INVALID_REV (legacy-import-mapping.md 3.1, 3.4). */
  rev(): number {
    const parsed = parseRevision(this.cell('rev'));
    if (parsed.kind === 'blank') this.warn('INVALID_REV', 'rev', 'Rev. is blank; 0 is used');
    return this.value(parsed, 'rev', 'INVALID_REV') ?? 0;
  }
}

/** Sample count / flag: N/A -> N/A, Y / N as typed, a number of samples -> Y. */
function sampleRequired(cell: Cell): string | null {
  const parsed = parseYesNo(cell);
  if (parsed.kind === 'value') return parsed.value;
  return typeof cell === 'number' && cell > 0 ? 'Y' : null;
}

function consultantCode(r: RowReader) {
  if (isTerminatedState(r.text('state'))) return 'TR' as const;
  const raw = r.text('status');
  const reading = normaliseConsultantCode(raw, r.env.profile.statusAliases);
  if (reading.warning !== null) r.warn(reading.warning, 'consultantCode', `"${raw ?? ''}" is not a status code; ignored`);
  return reading.code;
}

function remarksOf(r: RowReader): string | null {
  const midp = r.env.profile.midpInRemarks === true ? r.text('midpDocNo') : null;
  const extra = midp !== null && midp.toLowerCase() !== 'not applicable' ? `MIDP: ${midp}` : null;
  return [r.text('remarks', true), extra].filter((v): v is string => v !== null).join(' | ') || null;
}

/**
 * Category (SD, via the category map) and discipline of a row, with their warnings. The discipline warning comes from the
 * domain's classification (a code no canonical discipline or variant matches counts as Others, ADR-0017 A4).
 */
function classify(r: RowReader, mapped: string | undefined) {
  const { profile, disciplines } = r.env;
  const rawCategory = r.text('category');
  const rawDiscipline = r.text('discipline');
  const sourceDiscipline = normaliseDiscipline(rawDiscipline, disciplines) ?? rawDiscipline;
  const category = profile.logType === 'SD' ? (mapped ?? rawCategory) : null;
  if (profile.categoryTracked && mapped === undefined) {
    r.warn('UNKNOWN_CATEGORY', 'category', `Category "${rawCategory ?? ''}" is not in the category map`);
  }
  const lists = { categories: BUILTIN_LISTS.categories, materialItems: [], disciplines };
  const { warnings } = classificationOf({ logType: profile.logType, category, materialItem: null, sourceDiscipline }, lists);
  if (warnings.includes('UNKNOWN_DISCIPLINE')) r.warn('UNKNOWN_DISCIPLINE', 'sourceDiscipline', unknownDisciplineMessage(rawDiscipline ?? ''));
  return { category, sourceDiscipline };
}

function texts(r: RowReader): Pick<SubmittalRowData, 'subcontractor' | 'subconTransmittalNo' | 'workflowRef' | 'folderLink' | 'drawingNo' | 'drawingTitle' | 'clearCopy' | 'bbs' | 'manufacturer' | 'consultantResponseRef' | 'sampleRef' | 'sustainabilityReview' | 'transmittalToSubcon'> {
  return {
    subcontractor: r.text('subcontractor'), subconTransmittalNo: r.text('subconTransmittalNo'), workflowRef: r.text('workflowRef'),
    folderLink: r.text('folderLink'), drawingNo: r.text('drawingNo'), drawingTitle: r.text('drawingTitle', true),
    clearCopy: r.text('clearCopy'), bbs: r.text('bbs'), manufacturer: r.text('manufacturer'),
    consultantResponseRef: r.text('consultantResponseRef'), sampleRef: r.text('sampleRef'),
    sustainabilityReview: r.text('sustainabilityReview'), transmittalToSubcon: r.text('transmittalToSubcon'),
  };
}

function build(r: RowReader, mapped: string | undefined): SubmittalRowData {
  const sd = r.env.profile.logType === 'SD';
  const place = classify(r, mapped);
  return {
    logType: r.env.profile.logType, submittalRef: r.text('submittalRef') ?? '', rev: r.rev(), materialItem: null,
    category: place.category, sourceDiscipline: place.sourceDiscipline,
    title: sd ? r.text('title', true) : null, materialDescription: sd ? null : r.text('materialDescription', true),
    plannedSubmissionDate: null, dateSubmitted: r.date('dateSubmitted'), dateReturned: r.date('dateReturned'),
    consultantCode: consultantCode(r), overdueDays: 0, overdueSource: 'CALCULATED', remarks: remarksOf(r),
    ...buildLocations(r.env.profile, (f) => r.text(f)), ...texts(r),
    sheetCount: r.value(parseInteger(r.cell('sheetCount')), 'sheetCount', 'INVALID_NUMBER'),
    dateReceivedFromSubcon: r.date('dateReceivedFromSubcon', false), dateSentToSubcon: null,
    sampleRequired: sampleRequired(r.cell('sampleRequired')),
    customFields: {}, source: 'LEGACY', sourceFileId: r.env.sourceFileId, sourceRow: r.row, drawings: [], retired: false,
  };
}

function hasData(r: RowReader): boolean {
  const fields: LegacyField[] = ['dateSubmitted', 'title', 'drawingNo', 'materialDescription'];
  return fields.some((f) => cellText(r.cell(f)) !== null);
}

/**
 * One source row: ignored (empty), skipped (no Ref / MEP), held for review (Ref but no Date Submitted, D33) or a
 * single-drawing / single-material record.
 */
export function readLegacyRow(env: LegacyEnv, cells: readonly Cell[], excelRow: number): LegacyRowResult {
  const r = new RowReader(env, cells, excelRow);
  const ref = r.text('submittalRef');
  if (ref === null) {
    const skip: SkippedRow = { row: excelRow, reason: 'MISSING_MANDATORY', fields: ['Submittal Ref. No.'], ref: null };
    return hasData(r) ? { kind: 'skipped', skip } : { kind: 'ignored' };
  }
  const rawCategory = r.text('category');
  const mapped = env.profile.categoryTracked && rawCategory !== null ? mapLegacyCategory(env.profile.project, rawCategory) : undefined;
  if (mapped === OMITTED_MEP || isMepDiscipline(r.text('discipline'))) {
    return { kind: 'skipped', skip: { row: excelRow, reason: 'MEP_EXCLUDED', fields: [], ref } };
  }
  const undated = cellText(r.cell('dateSubmitted')) === null;
  const data = build(r, mapped);
  if (undated) return { kind: 'review', data, warnings: r.warnings, missing: ['Date Submitted'] };
  return { kind: 'row', data, warnings: r.warnings };
}
