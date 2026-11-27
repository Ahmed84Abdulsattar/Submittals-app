import { cellText } from '../cells';
import { normaliseSheetName, type Grid, type ReadWorkbook } from '../sheet-reader';
import { matchHeaders, type HeaderMatch } from './match-headers';
import type { MappingProfile } from './profile';
import type { FileRejection, FileWarning } from './types';

/** Every name a profile's log sheet may have (canonical first). */
export const sheetNamesOfProfile = (profile: MappingProfile): readonly string[] => [profile.sheet, ...(profile.sheetAliases ?? [])];

/** The workbook's own name of the profile's log sheet (tolerant: case, repeated spaces, aliases), or null. */
export function logSheetOf(sheetNames: readonly string[], profile: MappingProfile): string | null {
  const accepted = new Set(sheetNamesOfProfile(profile).map(normaliseSheetName));
  return sheetNames.find((n) => accepted.has(normaliseSheetName(n))) ?? null;
}

/** Picks the profile whose log sheet exists; none or several is a rejection (ambiguous / not found). */
export function selectProfile(
  workbook: ReadWorkbook,
  profiles: readonly MappingProfile[],
): { profile: MappingProfile; sheet: string } | { rejection: FileRejection } {
  const present = profiles.filter((p) => logSheetOf(workbook.sheetNames, p) !== null);
  const sheets = profiles.map((p) => p.sheet).join(' / ');
  const [first] = present;
  const sheet = first === undefined ? null : logSheetOf(workbook.sheetNames, first);
  if (present.length === 1 && first && sheet !== null) return { profile: first, sheet };
  const message = present.length === 0
    ? `The workbook has no log sheet (${sheets})`
    : `The workbook has more than one log sheet (${present.map((p) => p.sheet).join(', ')}); upload one log per file`;
  return { rejection: { code: 'SHEET_NOT_FOUND', message } };
}

/** Header row validation: empty row, unrecognised layout, missing required columns. */
export function checkHeaderRow(
  grid: Grid,
  profile: MappingProfile,
): { rejection: FileRejection } | { match: HeaderMatch } {
  const row = grid.rows[profile.headerRow - 1] ?? [];
  if (row.every((c) => cellText(c) === null)) {
    return { rejection: { code: 'HEADER_ROW_EMPTY', message: `Row ${profile.headerRow} of "${profile.sheet}" has no header text` } };
  }
  const match = matchHeaders(row, profile);
  if (match.ratio < profile.minHeaderMatch) {
    const percent = Math.round(match.ratio * 100);
    return { rejection: { code: 'PROFILE_NOT_RECOGNISED', message: `Only ${percent}% of the ${profile.id} ${profile.templateVersion} headers were found in row ${profile.headerRow}` } };
  }
  const missing = match.missing.filter((f) => f.required).map((f) => f.header);
  if (missing.length > 0) {
    return { rejection: { code: 'REQUIRED_COLUMN_MISSING', message: `Required column(s) missing: ${missing.join(', ')}`, names: missing } };
  }
  return { match };
}

/** File warnings derived from the header match (aliases, duplicates, optional / custom columns, partial match). */
export function headerWarnings(match: HeaderMatch, profile: MappingProfile): FileWarning[] {
  const out: FileWarning[] = [];
  const aliased = match.matched.filter((m) => m.viaAlias).map((m) => m.header);
  if (aliased.length > 0) out.push({ code: 'HEADER_ALIAS_USED', message: 'Columns found under an alternative header', names: aliased });
  const duplicates = match.custom.filter((c) => c.duplicateOf !== null).map((c) => c.header);
  if (duplicates.length > 0) out.push({ code: 'DUPLICATE_HEADER', message: 'A header repeats another column; the first one is used', names: duplicates });
  const optional = match.missing.filter((f) => !f.required && f.kind === 'input').map((f) => f.header);
  if (optional.length > 0) out.push({ code: 'OPTIONAL_COLUMN_MISSING', message: 'Optional column(s) not found; the field stays empty', names: optional });
  const custom = match.custom.filter((c) => c.duplicateOf === null).map((c) => c.header);
  if (custom.length > 0) out.push({ code: 'CUSTOM_COLUMN_FOUND', message: 'Extra columns are imported as custom fields', names: custom });
  const renamed = match.custom.filter((c) => c.renamed).map((c) => c.header);
  if (renamed.length > 0) out.push({ code: 'CUSTOM_COLUMN_FOUND', message: 'Reserved header name(s) were renamed before import', names: renamed });
  if (custom.length > profile.maxCustomColumns) {
    out.push({ code: 'TOO_MANY_CUSTOM_COLUMNS', message: `Only the first ${profile.maxCustomColumns} custom columns are imported`, names: custom.slice(profile.maxCustomColumns) });
  }
  if (match.ratio < profile.goodHeaderMatch) {
    out.push({ code: 'PROFILE_PARTIAL_MATCH', message: `${Math.round(match.ratio * 100)}% of the headers matched; check the template version` });
  }
  return out;
}
