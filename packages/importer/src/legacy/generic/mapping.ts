import { cellText } from '../../cells';
import { columnLetter, type Grid } from '../../sheet-reader';
import { normaliseHeader } from '../../unified/match-headers';
import type { LegacyLogType as LogType } from '../../unified/profile';
import type { FileRejection } from '../../unified/types';
import type { LegacyField, LegacyProfile } from '../legacy-types';
import { defineLegacy } from '../profiles-sd';
import type { DetectedSheet } from './detect';
import { missingOf } from './detect';
import { FIELD_LABELS } from './synonyms';

/**
 * A column mapping of one old-format log: where the headers are and which header holds which field. Header TEXT (not a
 * column letter), so the same mapping keeps working when someone inserts a column. Saved per project + log type (data).
 */
export interface LegacyMapping {
  readonly sheet: string;
  /** 1-based Excel row of the headers; data starts on the next row. */
  readonly headerRow: number;
  readonly logType: LogType;
  readonly columns: Readonly<Partial<Record<LegacyField, string>>>;
}

export const slug = (text: string): string => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Profile id of the saved mapping of a project + log type. */
export const customProfileId = (projectCode: string, logType: LogType): string => `legacy-custom-${slug(projectCode)}-${logType.toLowerCase()}`;

/** The mapping the detector proposes for a sheet (also what an admin edits before confirming). */
export function proposedMapping(sheet: DetectedSheet, logType: LogType): LegacyMapping {
  const columns: Partial<Record<LegacyField, string>> = {};
  for (const [field, column] of sheet.mapped) columns[field] = column.header;
  return { sheet: sheet.sheet, headerRow: sheet.headerRow, logType, columns };
}

function locationsOf(columns: ReadonlyMap<LegacyField, number>): LegacyProfile['locations'] {
  const present = (fields: readonly LegacyField[]): LegacyField[] => fields.filter((f) => columns.has(f));
  const pick = (name: 'location1' | 'location2' | 'location3', fields: readonly LegacyField[]) => {
    const list = present(fields);
    return list.length > 0 ? { [name]: list } : {};
  };
  return { ...pick('location1', ['package', 'building']), ...pick('location2', ['area']), ...pick('location3', ['zone', 'level']) };
}

export type ProfileResult = { readonly profile: LegacyProfile; readonly rejection: null } | { readonly profile: null; readonly rejection: FileRejection };

const invalid = (message: string, names: readonly string[] = []): ProfileResult => ({
  profile: null,
  rejection: { code: 'LEGACY_MAPPING_INVALID', message, names },
});

/**
 * Validates a mapping against the sheet it names and turns it into a legacy profile: every named header must exist in the
 * header row, and the required fields must be there. The profile reads exactly like a registered one (all revisions, MEP
 * excluded, drawings combined per Ref. + Rev., overdue calculated); categories are not mapped for unknown projects.
 */
export function profileFromMapping(mapping: LegacyMapping, grid: Grid | undefined, projectCode: string): ProfileResult {
  if (grid === undefined) return invalid(`Sheet "${mapping.sheet}" was not found in the file`, [mapping.sheet]);
  const headerCells = grid.rows[mapping.headerRow - 1] ?? [];
  const byHeader = new Map<string, number>();
  headerCells.forEach((cell, index) => {
    const key = normaliseHeader(cellText(cell) ?? '');
    if (key !== '' && !byHeader.has(key)) byHeader.set(key, index);
  });
  const columns = new Map<LegacyField, number>();
  const notFound: string[] = [];
  for (const [field, header] of Object.entries(mapping.columns) as [LegacyField, string][]) {
    const index = byHeader.get(normaliseHeader(header));
    if (index === undefined) notFound.push(header);
    else columns.set(field, index);
  }
  if (notFound.length > 0) return invalid(`The header row ${mapping.headerRow} of "${mapping.sheet}" has no column "${notFound.join('", "')}"`, notFound);
  const detected = new Map([...columns].map(([field, column]) => [field, { column, header: mapping.columns[field] ?? '' }]));
  const missing = missingOf(detected, mapping.logType);
  if (missing.length > 0) return invalid(`The mapping lacks: ${missing.map((f) => FIELD_LABELS[f] ?? f).join(', ')}`, missing);
  return { profile: buildProfile(mapping, columns, projectCode), rejection: null };
}

function buildProfile(mapping: LegacyMapping, columns: ReadonlyMap<LegacyField, number>, projectCode: string): LegacyProfile {
  const letters: Partial<Record<LegacyField, string>> = {};
  const headers: Partial<Record<LegacyField, string>> = {};
  for (const [field, index] of columns) {
    letters[field] = columnLetter(index);
    headers[field] = mapping.columns[field] ?? '';
  }
  return defineLegacy({
    id: customProfileId(projectCode, mapping.logType),
    project: projectCode,
    logType: mapping.logType,
    sheet: mapping.sheet,
    headerRow: mapping.headerRow,
    suggestedReviewDays: { rev0: 14, resubmission: 7 },
    columns: letters,
    headers,
    locations: locationsOf(columns),
    categoryTracked: false,
    generic: true,
  });
}
