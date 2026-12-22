import { MS_PER_DAY, type DashboardFigure, type DashboardValues } from '@innovo/domain';
import * as XLSX from 'xlsx';
import { BUILTIN_LISTS } from './lists';
import type { ReferenceLists } from './lists-types';
import type { FieldSpec, LogType, MappingProfile, UnifiedField } from './profile';

/** Text cell that must stay text even when it looks like a date or number (`'15/09/2026'`, `'0'`). */
export interface TextCell {
  readonly text: string;
}
export const asText = (text: string): TextCell => ({ text });

/** ISO date strings in date fields are written as Excel serial numbers; everything else is written as given. */
export type FixtureValue = string | number | null | TextCell;

export interface FixtureRow {
  readonly fields: Readonly<Partial<Record<UnifiedField, FixtureValue>>>;
  /** Custom column values by header text. */
  readonly custom?: Readonly<Record<string, FixtureValue>>;
}

export interface FixtureWorkbookSpec {
  readonly profile: MappingProfile;
  readonly header: {
    readonly name: string;
    readonly code: string;
    readonly client: string;
    readonly consultant: string;
    readonly mainContractor: string;
    readonly reviewDaysRev0: number;
    readonly reviewDaysResubmission: number;
  };
  readonly rows: readonly FixtureRow[];
  /** Headers of custom columns, written right of the last profile column. */
  readonly customHeaders?: readonly string[];
  /** Lists sheet content; `null` omits the Lists sheet (LISTS_SHEET_MISSING). Default: the template's sample lists. */
  readonly lists?: ReferenceLists | null;
  /** Log sheet name; default the profile's canonical name (tests of the tolerant names use an alias). */
  readonly sheetName?: string;
  /** The totals saved on the Dashboard sheet; without them the workbook has no such sheet. */
  readonly dashboard?: DashboardValues;
}

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

export function isoToSerial(iso: string): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - EXCEL_EPOCH_MS) / MS_PER_DAY);
}

function isText(value: FixtureValue): value is TextCell {
  return typeof value === 'object' && value !== null;
}

function toCell(spec: FieldSpec, value: FixtureValue | undefined): string | number | null {
  if (value === undefined || value === null) return null;
  if (isText(value)) return value.text;
  if (spec.type === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return isoToSerial(value);
  return value;
}

/** Excel column letters of a 0-based column index (0 = A, 25 = Z, 26 = AA). */
export function columnLetters(index: number): string {
  return XLSX.utils.encode_col(index);
}

function put(grid: (string | number | null)[][], ref: string, value: string | number): void {
  const cell = XLSX.utils.decode_cell(ref);
  while (grid.length <= cell.r) grid.push([]);
  const row = grid[cell.r] ?? [];
  while (row.length <= cell.c) row.push(null);
  row[cell.c] = value;
  grid[cell.r] = row;
}

const LOG_TITLES: Readonly<Record<LogType, string>> = { SD: 'SHOP DRAWING LOG', MS: 'MATERIAL SUBMITTAL LOG', AB: 'AS BUILT LOG' };

function logSheet(spec: FixtureWorkbookSpec): XLSX.WorkSheet {
  const { profile, header } = spec;
  const cells = profile.projectCells;
  const grid: (string | number | null)[][] = [];
  put(grid, 'A1', LOG_TITLES[profile.logType]);
  put(grid, 'B3', 'Project Name'); put(grid, cells.name, header.name);
  put(grid, 'B4', 'Project Code'); put(grid, cells.code, header.code);
  put(grid, 'B5', 'Client'); put(grid, cells.client, header.client);
  put(grid, 'B6', 'Consultant'); put(grid, cells.consultant, header.consultant);
  put(grid, 'G3', 'Main Contractor'); put(grid, cells.mainContractor, header.mainContractor);
  put(grid, cells.reviewDaysRev0Label, 'Review Days – Rev 0'); put(grid, cells.reviewDaysRev0, header.reviewDaysRev0);
  put(grid, cells.reviewDaysResubmissionLabel, 'Review Days – Resubmission');
  put(grid, cells.reviewDaysResubmission, header.reviewDaysResubmission);
  const customHeaders = spec.customHeaders ?? [];
  const headerRow = profile.headerRow - 1;
  [...profile.fields.map((f) => f.header), ...customHeaders].forEach((text, c) => put(grid, `${columnLetters(c)}${headerRow + 1}`, text));
  spec.rows.forEach((row, i) => {
    const excelRow = profile.firstDataRow + i;
    profile.fields.forEach((f, c) => {
      const value = toCell(f, row.fields[f.field]);
      if (value !== null) put(grid, `${columnLetters(c)}${excelRow}`, value);
    });
    customHeaders.forEach((h, j) => {
      const value = row.custom?.[h];
      if (value !== undefined && value !== null) put(grid, `${columnLetters(profile.fields.length + j)}${excelRow}`, isText(value) ? value.text : value);
    });
  });
  return XLSX.utils.aoa_to_sheet(grid);
}

/** Lists sheet in the template's block layout (row 1 headers; blocks side by side). */
function listsSheet(lists: ReferenceLists): XLSX.WorkSheet {
  const blocks: { headers: string[]; rows: string[][] }[] = [
    { headers: ['Seq', 'Category', 'Group', 'Group Code', 'Default Discipline'], rows: lists.categories.map((c) => [c.name.split(' ')[0] ?? '', c.name, c.group, c.groupCode, c.defaultDiscipline]) },
    { headers: ['Category', 'Material Item', 'Group Code'], rows: lists.materialItems.map((i) => [i.category, i.name, lists.categories.find((c) => c.name === i.category)?.groupCode ?? '']) },
    { headers: ['Code', 'Description', 'Next Action'], rows: lists.statuses.map((s) => [s.code, s.description, s.nextAction]) },
    { headers: ['Discipline', 'Description'], rows: lists.disciplines.map((d) => [d.code, d.name]) },
    { headers: ['Latest / Superseded'], rows: lists.latestSuperseded.map((v) => [v]) },
    { headers: ['Y / N'], rows: lists.yesNo.map((v) => [v]) },
    { headers: ['Sustainability'], rows: lists.sustainability.map((v) => [v]) },
    { headers: ['Location 1 – Phase / Package / Cluster'], rows: lists.locations.location1.map((v) => [v]) },
    { headers: ['Location 2 – Building / Block'], rows: lists.locations.location2.map((v) => [v]) },
    { headers: ['Location 3 – Zone / Part / Level'], rows: lists.locations.location3.map((v) => [v]) },
    { headers: ['Level codes (reference)'], rows: lists.levelCodes.map((v) => [v]) },
  ];
  const grid: (string | number | null)[][] = [];
  let column = 0;
  for (const block of blocks) {
    block.headers.forEach((h, j) => put(grid, `${columnLetters(column + j)}1`, h));
    block.rows.forEach((r, i) => r.forEach((v, j) => v !== '' && put(grid, `${columnLetters(column + j)}${i + 2}`, v)));
    column += block.headers.length + 1;
  }
  return XLSX.utils.aoa_to_sheet(grid);
}

/** The tiles of the template's Dashboard: column and label; the value is in the row under it. */
const TILES: Readonly<Record<DashboardFigure, readonly [column: string, label: string]>> = {
  total: ['A', 'Total Submittals'], approved: ['C', 'Approved (A + B)'], underReview: ['E', 'Under Review'],
  reviseOrRejected: ['G', 'Revise / Rejected'], overdue: ['I', 'Overdue w/ Consultant'], approvalRate: ['M', 'Approval Rate'],
};

function dashboardSheet(values: DashboardValues): XLSX.WorkSheet {
  const grid: (string | number | null)[][] = [];
  (Object.keys(TILES) as DashboardFigure[]).forEach((figure) => {
    const [column, label] = TILES[figure];
    const value = values[figure];
    put(grid, `${column}4`, label);
    if (value !== null) put(grid, `${column}5`, value);
  });
  return XLSX.utils.aoa_to_sheet(grid);
}

/** The template's own Lists, including the sample location lists of the Shop Drawing template. */
export const TEMPLATE_SAMPLE_LISTS: ReferenceLists = {
  ...BUILTIN_LISTS,
  locations: {
    location1: ['Project-wide', 'P01', 'P02', 'P03 – External'],
    location2: ['Project-wide', 'Tower A', 'Tower B', 'Podium', 'External Works'],
    location3: [
      'General / ALL', 'Zone-01 / B02-GF', 'Zone-02 / L01-L10', 'Core / L11-L20', 'Zone-03 / RF', 'North Elevation / L01-L20',
      'South Elevation / L01-L20', 'Roof / RF', 'Typical / L04-L20', 'Lobby / GF', 'Amenity / L03', 'Apartments / L21-L30',
      'Cores 1-2 / ALL', 'Pool Deck / PD', 'Landscape / GF', 'Entrance Plaza / GF',
    ],
  },
};

/** Builds a unified-layout .xlsx in memory from a spec. Test and mock-seed data only: never reads or writes a file. */
export function buildUnifiedWorkbook(spec: FixtureWorkbookSpec): Uint8Array {
  const wb = XLSX.utils.book_new();
  if (spec.dashboard !== undefined) XLSX.utils.book_append_sheet(wb, dashboardSheet(spec.dashboard), spec.profile.dashboard.sheet);
  XLSX.utils.book_append_sheet(wb, logSheet(spec), spec.sheetName ?? spec.profile.sheet);
  const lists = spec.lists === undefined ? TEMPLATE_SAMPLE_LISTS : spec.lists;
  if (lists !== null) XLSX.utils.book_append_sheet(wb, listsSheet(lists), 'Lists');
  const bytes: unknown = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
}
