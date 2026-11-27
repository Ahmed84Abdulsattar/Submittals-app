import { normaliseConsultantCode } from '../rules/consultant-code';
import type { SubmittalRowData } from '../submittal';
import { row } from './builders';

/**
 * The 40 imported rows of the synthetic Shop Drawing log (docs/data/fixtures/sd-synthetic-plan.md), as the importer
 * hands them over: Ref trimmed, Rev 'A' -> 0, serial-12 Date Returned dropped, text dates parsed, raw consultant code.
 * Skipped rows 40–42 are not here. Expected numbers: docs/data/fixtures/sd-synthetic-expected.json.
 */
type Plan = readonly [
  excelRow: number,
  ref: string,
  rev: number,
  category: string,
  loc: readonly [string, string, string],
  planned: string | null,
  submitted: string | null,
  returned: string | null,
  code: string | null,
  clearCopy: string | null,
  overdue: number | null,
];

type Loc = readonly [string, string, string];
const A1: Loc = ['P01', 'Tower A', 'Zone-01 / B02-GF'];
const B1: Loc = ['P01', 'Tower B', 'Core / L11-L20'];
const B2: Loc = ['P01', 'Tower B', 'Zone-02 / L01-L10'];
const TA: Loc = ['P02', 'Tower A', 'Typical / L04-L20'];
const TB: Loc = ['P02', 'Tower B', 'Typical / L04-L20'];
const LBB: Loc = ['P02', 'Tower B', 'Lobby / GF'];
const LBA: Loc = ['P02', 'Tower A', 'Lobby / GF'];
const EXT: Loc = ['P03 – External', 'External Works', 'Zone-03 / RF'];
const SOUTH: Loc = ['P03 – External', 'Podium', 'South Elevation / L01-L20'];
const WIDE: Loc = ['Project-wide', 'External Works', 'General / ALL'];
const PROJ: Loc = ['Project-wide', 'Project-wide', 'General / ALL'];
const NORTH: Loc = ['P03 – External', 'Tower C', 'North Elevation / L01-L20'];

// prettier-ignore
const PLAN: readonly Plan[] = [
  [10, 'STR-0001', 0, '1.04 Concrete Works', A1, '2026-01-05', '2026-01-08', '2026-01-20', 'A', null, null],
  [11, 'STR-0002', 0, '1.05 Reinforcement', A1, '2026-01-26', '2026-02-02', '2026-02-16', 'C', null, null],
  [12, 'STR-0002', 1, '1.05 Reinforcement', A1, null, '2026-02-25', '2026-03-04', 'B', null, null],
  [13, 'STR-0003', 0, '1.09 Structural Steel', B1, '2026-02-23', '2026-03-02', '2026-03-16', 'D', null, null],
  [14, 'STR-0003', 1, '1.09 Structural Steel', B1, null, '2026-03-30', '2026-04-06', 'C', null, null],
  [15, 'STR-0003', 2, '1.09 Structural Steel', B1, null, '2026-04-15', '2026-04-20', 'B', 'Y', null],
  [16, 'ARC-0004', 0, '3.04 Tiling', TA, '2026-04-27', '2026-05-04', '2026-05-18', 'B', 'N', null],
  [17, 'ARC-0005', 0, '3.01 Partitions', TA, '2026-05-04', '2026-05-11', '2026-05-25', 'Code 2', null, null],
  [18, 'ARC-0006', 0, '3.07 Ceilings', LBB, '2026-05-25', '2026-06-01', '2026-06-10', 'e', null, null],
  [19, 'FAC-0007', 0, '2.01 Curtain Wall, Windows & Glazing', NORTH, '2026-06-08', '2026-06-15', null, null, null, 112],
  [20, 'FAC-0008', 0, '2.02 External Cladding', SOUTH, '2026-09-14', '2026-09-20', null, null, null, 15],
  [21, 'FAC-0009', 0, '2.02 External Cladding', SOUTH, '2026-08-25', '2026-09-01', '2026-09-12', 'C', null, null],
  [22, 'FAC-0009', 1, '2.02 External Cladding', SOUTH, null, '2026-10-05', null, null, null, 7],
  [23, 'ARC-0010', 0, '3.08 Doors & Ironmongery', TB, '2026-10-05', '2026-10-10', null, null, null, null],
  [24, 'ARC-0011', 0, '3.08 Doors & Ironmongery', TB, '2026-09-07', '2026-09-14', '2026-09-30', 'C', null, null],
  [25, 'ARC-0011', 1, '3.08 Doors & Ironmongery', TB, null, '2026-10-10', null, null, null, 2],
  [26, 'ID-0012', 0, '3.13 FF&E and Furnishings', ['P02', 'Tower A', 'Amenity / L03'], '2026-10-05', null, null, null, null, null],
  [27, 'ID-0013', 0, '3.14 Signage & Wayfinding', LBA, '2026-10-12', null, null, null, null, null],
  [28, 'ID-0014', 0, '3.09 Joinery', LBB, '2026-11-02', null, null, null, null, null],
  [29, 'LAN-0015', 0, '5.03 Hardscape', EXT, '2026-10-19', null, null, null, null, null],
  [30, 'LAN-0016', 0, '5.04 Softscape', EXT, '2026-07-27', '2026-08-03', '2026-08-12', 'TR', null, null],
  [31, 'LAN-0017', 0, '5.05 Irrigation', EXT, '2026-06-24', '2026-07-01', '2026-07-15', 'A', null, null],
  [32, 'LAN-0018', 0, '5.04 Softscape', EXT, '2026-02-23', '2026-03-02', '2026-03-16', 'C', null, null],
  [33, 'LAN-0018', 1, '5.04 Softscape', EXT, null, '2026-04-01', null, 'TR', null, 194],
  [34, 'CIV-0019', 0, '5.01 Infrastructure & Utilities', WIDE, '2026-03-30', '2026-04-06', '2026-04-20', '3', null, null],
  [35, 'CIV-0020', 0, '5.01 Infrastructure & Utilities', WIDE, '2026-04-27', '2026-05-04', '2026-05-18', 'D', null, null],
  [36, 'CIV-0021', 0, '0.02 Coordination & General Drawings', PROJ, '2026-06-29', '2026-07-06', '2026-07-20', '1', null, null],
  [37, 'GEN-0022', 0, '0.01 Site Logistics & Temporary Works', PROJ, '2026-03-09', '2026-03-16', '2026-03-30', '4', null, null],
  [38, 'STR-0023', 0, '1.02 Piling & Foundations', A1, '2026-05-18', '2026-05-25', '2026-06-08', 'W', null, null],
  [39, 'STR-0024', 0, 'Foundations & Piles', A1, '2026-08-25', '2026-09-01', '2026-09-15', 'B', null, null],
  [43, 'STR-0028', 0, '1.04 Concrete Works', B2, '2026-07-27', '2026-08-03', '2026-08-17', 'C', null, null],
  [44, 'STR-0028', 0, '1.04 Concrete Works', B2, null, '2026-09-01', '2026-09-14', 'B', 'Y', null],
  [45, 'ARC-0029', 0, '3.03 Internal Plaster & Wall Finishes', TA, '2026-09-01', '2026-09-08', null, 'Replied by Abdallah', null, 27],
  [46, 'ARC-0030', 0, '3.07 Ceilings', LBB, '2026-09-03', '2026-09-10', '2026-09-17', 'B', 'Y', null],
  [47, 'ARC-0031', 0, '3.07 Ceilings', LBA, '2026-09-24', '2026-10-01', null, null, null, null],
  [48, 'ARC-0032', 0, '3.03 Internal Plaster & Wall Finishes', TA, '2026-09-30', null, null, null, null, null],
  [49, 'ARC-0034', 0, '3.05 stone & solid surface ', LBB, '2026-08-10', '2026-08-17', '2026-08-31', ' b ', 'Y', null],
  [50, 'ARC-0033', 0, '3.11 Bathroom Fit-out', TB, '2026-09-08', '2026-09-15', '2026-09-29', 'A', null, null],
  [51, 'ARC-0035', 0, '3.05 Stone & Solid Surface', LBB, '2026-12-01', null, null, null, null, null],
  [52, 'CIV-0036', 0, '5.01 Infrastructure & Utilities', WIDE, '2026-09-15', '2026-09-22', '2026-09-18', 'B', 'Y', null],
];

export function sdSyntheticRows(): SubmittalRowData[] {
  return PLAN.map(
    ([
      sourceRow,
      ref,
      rev,
      category,
      loc,
      planned,
      submitted,
      returned,
      code,
      clearCopy,
      overdue,
    ]) =>
      row({
        logType: 'SD',
        sourceRow,
        submittalRef: `SYN1-SD-${ref}`,
        rev,
        category,
        location1: loc[0],
        location2: loc[1],
        location3: loc[2],
        plannedSubmissionDate: planned,
        dateSubmitted: submitted,
        dateReturned: returned,
        consultantCode: normaliseConsultantCode(code).code,
        clearCopy,
        overdueDays: overdue ?? 0,
      }),
  );
}
