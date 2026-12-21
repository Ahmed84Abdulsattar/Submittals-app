import type { ProjectSettings, SubmittalRowData } from '@innovo/domain';
import type { RowView, StoredRow } from './row-model';
import { viewRows } from './row-views';
import { storedRow, testSettings, TODAY } from './rows.fixture';

/**
 * A varied log for the register index tests (ADR-0029): every lifecycle state, duplicate Ref.+Rev., Refs that differ in
 * case and spaces, TR, rejected twice, legacy rows with calculated overdue, merged subcontractors, blank and unknown
 * values, non-ASCII text, and dates on each side of TODAY and of the 14 / 28 day windows. Never imported by production code.
 */

export const CASES_SETTINGS: ProjectSettings = {
  ...testSettings(),
  subcontractorAliases: [{ fromKey: 'gulfstl', toKey: 'gulfsteel', toName: 'Gulf Steel LLC' }],
};

let next = 0;
const id = (): string => `00000000-0000-4000-8000-${String((next += 1)).padStart(12, '0')}`;

type Lifecycle = Parameters<typeof storedRow>[1];
const sd = (data: Partial<SubmittalRowData>, lifecycle: Lifecycle = {}): StoredRow => storedRow(data, { id: id(), ...lifecycle });
const ms = (data: Partial<SubmittalRowData>): StoredRow => sd({ logType: 'MS', ...data });

const REJECTED = { dateSubmitted: '2026-08-01', dateReturned: '2026-08-10', consultantCode: 'C' } as const;

function sdRows(): StoredRow[] {
  return [
    sd({ submittalRef: 'A-1', dateSubmitted: '2026-09-10', consultantCode: 'B', subcontractor: 'Alpha Co', location2: 'Tower A', category: '1.04 Concrete Works' }),
    sd({ submittalRef: 'A-1', rev: 1, dateSubmitted: '2026-10-01', subcontractor: 'M/s Alpha L.L.C.', location1: 'Zone 1' }),
    sd({ submittalRef: 'a-2', plannedSubmissionDate: '2026-09-20', subcontractor: 'Beta', title: 'Façade mock-up' }),
    sd({ submittalRef: 'A-3', dateSubmitted: '2026-09-25', overdueDays: 4, title: 'Slab reinforcement', subcontractor: 'Gulf Stl' }),
    sd({ submittalRef: 'A-4', subcontractor: '  ', location3: '  Level  2 ' }),
    sd({ submittalRef: 'A-5', plannedSubmissionDate: '2026-10-25', category: 'Unknown things', drawingNo: 'DWG-005' }),
    sd({ submittalRef: 'A-6', plannedSubmissionDate: '2026-11-10', subcontractor: 'GULF STEEL', drawingTitle: 'Stair 3' }),
    sd({ submittalRef: 'A-7', dateSubmitted: '2026-10-10', subcontractor: 'Ωmega', category: '2.01 Joinery' }),
    sd({ submittalRef: 'A-8', dateSubmitted: '2026-09-01', overdueDays: 20 }),
    sd({ submittalRef: 'A-8', dateSubmitted: '2026-09-02', overdueDays: 9 }),
    sd({ submittalRef: 'A 9', ...REJECTED }),
    sd({ submittalRef: 'a  9', rev: 1, ...REJECTED, consultantCode: 'D' }),
    sd({ submittalRef: 'A 9', rev: 2, dateSubmitted: '2026-10-15' }),
    sd({ submittalRef: 'A-10', rev: 1, dateSubmitted: '2026-08-01', consultantCode: 'TR' }),
    sd({ submittalRef: 'A-10', rev: 0, dateSubmitted: '2026-07-01', dateReturned: '2026-07-20', consultantCode: 'A', overdueDays: 3 }),
    sd({ submittalRef: '10-B', dateSubmitted: '2026-10-18', subcontractor: 'beta' }),
    sd({ submittalRef: 'L-1', source: 'LEGACY', retired: true, overdueSource: 'CALCULATED', dateSubmitted: '2026-09-01' }, { retiredAt: '2026-10-01T00:00:00Z' }),
    sd({ submittalRef: 'R-1', dateSubmitted: '2026-09-15', overdueDays: 2 }, { removedAt: '2026-10-02T00:00:00Z' }),
    sd({ submittalRef: 'A-11', source: 'LEGACY', overdueSource: 'CALCULATED', dateSubmitted: '2026-09-01' }),
    sd({ submittalRef: 'A-12', dateSubmitted: '2026-10-25', title: 'Due back in 20 days' }),
  ];
}

function msRows(): StoredRow[] {
  return [
    ms({ submittalRef: 'M-1', materialItem: 'Ready mix concrete', dateSubmitted: '2026-09-02', materialDescription: 'C40 Mix' }),
    ms({ submittalRef: 'M-2', materialItem: 'Unlisted item', plannedSubmissionDate: '2026-10-30', subcontractor: 'Gamma' }),
    ms({ submittalRef: 'M-3', materialItem: 'Ready mix concrete', dateSubmitted: '2026-10-12', dateReturned: '2026-10-14', consultantCode: 'A' }),
  ];
}

/** Every row of the cases (SD and MS), evaluated for TODAY. */
export function caseViews(): RowView[] {
  next = 0;
  const rows = [...sdRows(), ...msRows()];
  return viewRows(rows, [], CASES_SETTINGS, TODAY);
}
