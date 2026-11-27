import { cellText } from '../cells';
import type { Cell, Grid } from '../sheet-reader';

/** "Project Name: X", "Project Name  :  X", "PROJECT NAME" (value in a cell to the right) or "PROJECT: X". */
const LABEL = /^project\s*(?:name\s*:?|:)\s*(.*)$/i;
/** How far right of a bare label the value may sit (merged label cells). */
const VALUE_REACH = 3;
const MAX_LENGTH = 200;

/** Drops a leading project code ("i121-", "ii134 - ") and trailing dashes; '' when nothing is left. */
function clean(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/^i+\d+\s*[-–:]\s*/i, '')
    .replace(/[\s\-–:]+$/, '')
    .trim()
    .slice(0, MAX_LENGTH);
}

function nameInRow(row: readonly Cell[]): string | null {
  for (let c = 0; c < row.length; c++) {
    const label = LABEL.exec(cellText(row[c] ?? null) ?? '');
    if (!label) continue;
    const inline = clean(label[1] ?? '');
    if (inline !== '') return inline;
    for (let next = c + 1; next <= c + VALUE_REACH && next < row.length; next++) {
      const value = clean(cellText(row[next] ?? null) ?? '');
      if (value !== '') return value;
    }
    return null;
  }
  return null;
}

/**
 * The project name an old-format log shows above its table ("Project Name: …"), read from the log's own sheet only (other
 * sheets of these workbooks are often copies from another project). Null when the file has none or it is empty: the
 * project then keeps its code as its name.
 */
export function projectNameAbove(grid: Grid, headerRow: number): string | null {
  for (let r = 0; r < Math.min(headerRow - 1, grid.rows.length); r++) {
    const found = nameInRow(grid.rows[r] ?? []);
    if (found !== null) return found;
  }
  return null;
}
