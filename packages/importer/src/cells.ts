import { isCellError, type Cell } from './sheet-reader';

/** Text of a cell, trimmed, inner line breaks kept; numbers are written without a trailing ".0". Errors and blanks are null. */
export function cellText(cell: Cell): string | null {
  if (cell === null || isCellError(cell)) return null;
  const text = typeof cell === 'string' ? unescapeFormulaText(cell.trim()) : String(cell).trim();
  return text === '' ? null : text;
}

/** Undoes the export's `safeText` guard: "'=SUM" -> "=SUM", "'-50 mm" -> "-50 mm". Other apostrophes stay. */
function unescapeFormulaText(text: string): string {
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}
