import { cellText } from '../../cells';
import type { Grid } from '../../sheet-reader';
import { normaliseHeader } from '../../unified/match-headers';
import type { LegacyLogType as LogType } from '../../unified/profile';
import type { LegacyField } from '../legacy-types';
import {
  CORE_REQUIRED, DESCRIPTOR_ANY_OF, DESCRIPTION_HEADERS, LEGACY_SYNONYMS, MS_SIGNALS, SD_SIGNALS,
} from './synonyms';

/** The header rows are looked for in the first rows of each sheet. */
export const HEADER_SCAN_ROWS = 40;
/** A sheet needs at least this many recognised headers (one of them the Submittal Ref.) to count as a log. */
const MIN_FIELDS = 3;

export interface DetectedColumn {
  readonly column: number;
  readonly header: string;
}

export interface DetectedSheet {
  readonly sheet: string;
  /** 1-based Excel row of the headers. */
  readonly headerRow: number;
  readonly logType: LogType | null;
  /** Every non-empty header text of the row, in column order. */
  readonly headers: readonly DetectedColumn[];
  /** Field to the column it was recognised in. */
  readonly mapped: ReadonlyMap<LegacyField, DetectedColumn>;
  /** Required fields that are not mapped (including the "what is it about" field). */
  readonly missing: readonly LegacyField[];
  readonly score: number;
  /** The first data rows under the header, as trimmed text, entry i = column i + 1 (for the mapping screen). */
  readonly sampleRows: readonly (readonly string[])[];
}

interface RowMatch {
  readonly row: number;
  readonly mapped: Map<LegacyField, DetectedColumn>;
  readonly headers: DetectedColumn[];
  /** Fields that two columns claim with the same score: a choice only the admin can make. */
  readonly ambiguous: ReadonlySet<LegacyField>;
  /** A bare "Description" header: the SD title or the material description, decided by the log type. */
  readonly description: DetectedColumn | null;
  readonly score: number;
}

/** Field of one header text: an exact synonym, or a longer header that contains a multi-word synonym. */
function fieldOf(text: string): { field: LegacyField; score: number } | 'description' | null {
  const key = normaliseHeader(text);
  if (key === '') return null;
  if (DESCRIPTION_HEADERS.includes(key)) return 'description';
  const exact = LEGACY_SYNONYMS.get(key);
  if (exact !== undefined) return { field: exact, score: 1 };
  const words = new Set(key.split(' '));
  let best: { field: LegacyField; score: number; size: number } | null = null;
  for (const [synonym, field] of LEGACY_SYNONYMS) {
    const parts = synonym.split(' ');
    if (parts.length < 2 || parts.length > words.size || !parts.every((p) => words.has(p))) continue;
    if (best === null || parts.length > best.size) best = { field, score: 0.6, size: parts.length };
  }
  return best === null ? null : { field: best.field, score: best.score };
}

function matchRow(grid: Grid, index: number): RowMatch {
  const cells = grid.rows[index] ?? [];
  const mapped = new Map<LegacyField, DetectedColumn>();
  const scores = new Map<LegacyField, number>();
  const ambiguous = new Set<LegacyField>();
  const headers: DetectedColumn[] = [];
  const descriptions: DetectedColumn[] = [];
  cells.forEach((cell, column) => {
    const text = cellText(cell);
    if (text === null) return;
    const header = { column, header: text.replace(/\s+/g, ' ').trim() };
    headers.push(header);
    const hit = fieldOf(text);
    if (hit === 'description') descriptions.push(header);
    else if (hit !== null) {
      const known = scores.get(hit.field) ?? 0;
      if (known < hit.score) {
        mapped.set(hit.field, header);
        scores.set(hit.field, hit.score);
        ambiguous.delete(hit.field);
      } else if (known === hit.score) ambiguous.add(hit.field);
    }
  });
  return { row: index + 1, mapped, headers, ambiguous, description: descriptions[0] ?? null, score: [...scores.values()].reduce((a, b) => a + b, 0) };
}

/** The log type the matched headers point to; null when they do not decide. A requested type always wins. */
export function logTypeOf(mapped: ReadonlyMap<LegacyField, DetectedColumn>, requested: LogType | null): LogType | null {
  if (requested !== null) return requested;
  const sd = SD_SIGNALS.filter((f) => mapped.has(f)).length;
  const ms = MS_SIGNALS.filter((f) => mapped.has(f)).length;
  const ref = (mapped.get('submittalRef')?.header ?? '').toLowerCase();
  const sdHint = /\b(sd|shop)\b/.test(ref) ? 1 : 0;
  const msHint = /\b(material|mar|ms)\b/.test(ref) ? 1 : 0;
  if (sd + sdHint === ms + msHint) return null;
  return sd + sdHint > ms + msHint ? 'SD' : 'MS';
}

/** The generic "description" header means the SD title or the material description, depending on the log. */
function resolveDescription(mapped: Map<LegacyField, DetectedColumn>, description: DetectedColumn | null, logType: LogType | null): void {
  if (description === null || logType === null) return;
  const target: LegacyField = logType === 'SD' ? 'title' : 'materialDescription';
  if (!mapped.has(target)) mapped.set(target, description);
}

export function missingOf(mapped: ReadonlyMap<LegacyField, DetectedColumn>, logType: LogType | null): LegacyField[] {
  const missing = CORE_REQUIRED.filter((f) => !mapped.has(f));
  if (logType !== null && !DESCRIPTOR_ANY_OF[logType].some((f) => mapped.has(f))) missing.push(DESCRIPTOR_ANY_OF[logType][0] as LegacyField);
  return missing;
}

const SAMPLE_ROWS = 5;
const SAMPLE_COLUMNS = 20;
const SAMPLE_CHARS = 80;

/** The first rows under the header: raw cell text, at most 20 columns, 80 characters each, '' for an empty cell. */
function sampleRowsOf(grid: Grid, headerRow: number, headers: readonly DetectedColumn[]): string[][] {
  const width = Math.min(SAMPLE_COLUMNS, Math.max(0, ...headers.map((h) => h.column + 1)));
  const out: string[][] = [];
  for (let r = headerRow; r < Math.min(grid.rows.length, headerRow + SAMPLE_ROWS); r++) {
    const cells = grid.rows[r] ?? [];
    out.push(Array.from({ length: width }, (_, c) => (cellText(cells[c] ?? null) ?? '').replace(/\s+/g, ' ').trim().slice(0, SAMPLE_CHARS)));
  }
  return out;
}

/** Best header row of one sheet, or null when no row looks like the headers of a log. */
export function detectSheet(grid: Grid, requested: LogType | null): DetectedSheet | null {
  let best: RowMatch | null = null;
  for (let i = 0; i < Math.min(grid.rows.length, HEADER_SCAN_ROWS); i++) {
    const match = matchRow(grid, i);
    const distinct = match.mapped.size;
    if (distinct >= MIN_FIELDS && match.mapped.has('submittalRef') && (best === null || match.score > best.score)) best = match;
  }
  if (best === null) return null;
  const logType = logTypeOf(best.mapped, requested);
  resolveDescription(best.mapped, best.description, logType);
  return { sheet: grid.name, headerRow: best.row, logType, headers: best.headers, mapped: best.mapped, missing: [...new Set([...missingOf(best.mapped, logType), ...CORE_REQUIRED.filter((f) => best.ambiguous.has(f))])], score: best.score, sampleRows: sampleRowsOf(grid, best.row, best.headers) };
}
