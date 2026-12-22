import type { LegacyFixtureRow } from './build-legacy';

/**
 * A small anonymised extract that every legacy profile can hold (only the required columns are filled): written into
 * each profile's own sheet and columns by `buildLegacyWorkbook`, it runs in CI where the real logs are never present.
 * The figures it must give are in docs/data/fixtures/legacy-extract-expected.json, counted by hand:
 * - EXT-001 Rev 0 C, then Rev 1 B: Rev 0 is superseded (S), Rev 1 is the latest (L);
 * - EXT-002 submitted 1 Sep 2026 without a reply: under review and, with 14 review days, overdue on 19 Oct 2026;
 * - EXT-003 A;
 * - a row without a Submittal Ref. No.: skipped;
 * - EXT-004 without a Date Submitted: held for review, in no figure.
 */
export const LEGACY_EXTRACT_ROWS: readonly LegacyFixtureRow[] = [
  { submittalRef: 'EXT-001', rev: 0, dateSubmitted: '2026-07-01', dateReturned: '2026-07-15', status: 'C' },
  { submittalRef: 'EXT-001', rev: 1, dateSubmitted: '2026-08-01', dateReturned: '2026-08-10', status: 'B' },
  { submittalRef: 'EXT-002', rev: 0, dateSubmitted: '2026-09-01', dateReturned: null, status: null },
  { submittalRef: 'EXT-003', rev: 0, dateSubmitted: '2026-08-05', dateReturned: '2026-08-20', status: 'A' },
  { submittalRef: null, rev: 0, dateSubmitted: '2026-08-01', dateReturned: '2026-08-12', status: 'B' },
  { submittalRef: 'EXT-004', rev: 0, dateSubmitted: null, dateReturned: null, status: null },
];
