import { describe, expect, it } from 'vitest';
import { computeKpis } from '@innovo/domain';
import { buildLegacyWorkbook } from '../fixtures/build-legacy';
import { LEGACY_EXTRACT_ROWS } from '../fixtures/legacy-extract';
import { importLegacy } from '../legacy/import-legacy';
import { LEGACY_PROFILES } from '../legacy/profiles';
import { BUILTIN_LISTS } from '../unified/lists';
import { projectSettingsFromImport } from '../unified/settings';
import { fixtureJson } from './support';

/**
 * The transitional legacy importer (ADR-0011) in CI: the real logs (source-data/legacy) are never committed, so every
 * registered profile reads the same anonymised extract and must give the hand-counted figures of
 * legacy-extract-expected.json. legacy-local.test.ts checks the full files where they exist. The extract's headers are
 * written from the same profile that reads it (buildLegacyWorkbook), so this proves each profile reads its own layout
 * and gives the figures; whether a profile still fits the real file's headers is left to legacy-local.test.ts.
 */
interface ExtractExpected {
  readonly reportDate: string;
  readonly reviewDays: { readonly rev0: number; readonly resubmission: number };
  readonly rowsImported: number;
  readonly rowsSkipped: number;
  readonly rowsInReview: number;
  readonly revisionStates: Readonly<Record<string, number>>;
  readonly latestStatusCounts: Readonly<Record<string, number>>;
  readonly kpis: Readonly<Record<string, number>>;
}

const expected = fixtureJson<ExtractExpected>('legacy-extract-expected.json');

describe('legacy extract read by every registered profile', () => {
  it('has profiles to check (an empty registry would pass every loop below)', () => {
    expect(LEGACY_PROFILES.length).toBeGreaterThan(0);
  });

  for (const profile of LEGACY_PROFILES) {
    describe(`profile ${profile.id}`, () => {
      const result = importLegacy(buildLegacyWorkbook(profile, LEGACY_EXTRACT_ROWS), { profileId: profile.id, sourceFileId: profile.id });

      it('imports, skips and holds the rows as counted', () => {
        expect(result.rejection).toBeNull();
        expect(result.summary).toMatchObject({
          rowsImported: expected.rowsImported,
          rowsSkipped: expected.rowsSkipped,
          rowsInReview: expected.rowsInReview,
        });
        expect(result.review.map((r) => r.ref)).toEqual(['EXT-004']);
      });

      it('gives the hand-counted L / S / X, statuses and calculated figures', () => {
        const rows = result.records.map((r) => r.data);
        const settings = projectSettingsFromImport(BUILTIN_LISTS, expected.reviewDays);
        const kpis = computeKpis(rows, settings, { today: expected.reportDate });
        expect(kpis.revisionStates).toEqual(expected.revisionStates);
        expect(kpis.statusCounts).toEqual(expected.latestStatusCounts);
        const { tiles } = kpis;
        expect({
          total: tiles.total,
          approved: tiles.approved.count,
          underReview: tiles.underReview.count,
          reviseOrRejected: tiles.reviseOrRejected.count,
          overdue: tiles.overdue.count,
          lateVsPlan: tiles.lateVsPlan.count,
        }).toEqual({ ...expected.kpis, approvalRate: undefined });
        expect(kpis.approvalRate ?? 0).toBeCloseTo(expected.kpis['approvalRate'] ?? -1, 3);
      });
    });
  }
});
