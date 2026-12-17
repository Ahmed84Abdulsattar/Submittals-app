import { DASHBOARD_FIGURES, dashboardValuesOf, NO_DASHBOARD_VALUES, type DashboardFigure, type DashboardFigures, type DashboardValues, type IsoDate, type SubmittalRowData } from '@innovo/domain';
import type { Cell, Grid } from '../sheet-reader';
import type { ReferenceLists } from './lists-types';
import type { DashboardSheetSpec } from './profile';
import { projectSettingsFromImport } from './settings';

/** "Approved (A + B)" and "APPROVED  (A+B)" are the same label: lower case, letters, digits and % only. */
const words = (text: string): string => text.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

const startsWithWords = (text: string, label: string): boolean => text === label || text.startsWith(`${label} `);

const figureOf = (text: string, spec: DashboardSheetSpec): DashboardFigure | null =>
  DASHBOARD_FIGURES.find((f) => spec.labels[f].some((l) => startsWithWords(words(text), words(l)))) ?? null;

/** A saved number; a rate may have been saved as text ("62.5%"). An error or any other text is no value. */
function valueOf(cell: Cell, figure: DashboardFigure): number | null {
  const percent = typeof cell === 'string' ? /^(\d+(?:\.\d+)?)\s*%$/.exec(cell.trim()) : null;
  const value = percent === null ? cell : Number(percent[1]) / 100;
  if (typeof value !== 'number' || !(value >= 0)) return null;
  return figure === 'approvalRate' ? value : percent === null && Number.isInteger(value) ? value : null;
}

/**
 * The values Excel saved on the Dashboard sheet, each in the cell under its label; null where it saved none (no such sheet, an
 * error, a formula that was never calculated). Only the first label from the top counts, with or without a value: the tables
 * lower down repeat the words for other counts.
 */
export function readDashboard(grid: Grid | undefined, spec: DashboardSheetSpec): DashboardValues {
  const found = new Map<DashboardFigure, number | null>();
  grid?.rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      const figure = typeof cell === 'string' ? figureOf(cell, spec) : null;
      if (figure !== null && !found.has(figure)) found.set(figure, valueOf(grid.rows[r + 1]?.[c] ?? null, figure));
    }),
  );
  return { ...NO_DASHBOARD_VALUES, ...Object.fromEntries(found) };
}

export interface DashboardFiguresInput {
  /** What the file saved (`UnifiedImportResult.dashboard`). */
  readonly excel: DashboardValues;
  /** The rows the app takes from the file, before corrections. */
  readonly rows: readonly SubmittalRowData[];
  readonly lists: ReferenceLists;
  readonly today: IsoDate;
}

/** Needed to build settings; none of the compared figures depends on them (Overdue Days is read as saved). */
const REVIEW_DAYS = { rev0: 14, resubmission: 14 };

/** Both sides of the check, as they are kept with the file (API and mock API). */
export function dashboardFiguresOf(input: DashboardFiguresInput): DashboardFigures {
  const settings = projectSettingsFromImport(input.lists, REVIEW_DAYS);
  return { excel: input.excel, app: dashboardValuesOf(input.rows, settings, input.today) };
}
