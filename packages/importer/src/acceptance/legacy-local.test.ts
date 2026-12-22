import { describe, expect, it } from 'vitest';
import { computeKpis, type SubmittalRowData } from '@innovo/domain';
import { importLegacy, type LegacyImportResult } from '../legacy/import-legacy';
import { BUILTIN_LISTS } from '../unified/lists';
import { projectSettingsFromImport } from '../unified/settings';
import { countBy, fixtureJson } from './support';
import { legacyFileExists, LEGACY_FILES, readLegacyFile } from './legacy-files';

const TODAY = '2026-10-19';

interface FileExpected {
  profile: string;
  imported: number;
  drawingRows: number;
  skipped: Record<string, number>;
  mepExcluded: number;
  rowsSkipped: number;
  /** D33: review rows (SD combined per Ref + Rev) and the source rows behind them. */
  review: number;
  reviewSourceRows: number;
  warnings: Record<string, number>;
}
interface ProjectExpected {
  project: string;
  logType: 'SD' | 'MS';
  profiles: string[];
  reviewDays: { rev0: number; resubmission: number };
  imported: number;
  revisionStates: Record<string, number>;
  latestStatusCounts: Record<string, number>;
  kpis: { total: number; approved: number; underReview: number; reviseOrRejected: number; overdue: number; lateVsPlan: number; approvalRate: number };
  latestDisciplineCounts: Record<string, number>;
  warnings: Record<string, number>;
}
interface LegacyExpected {
  perFile: Record<string, FileExpected>;
  perProject: Record<string, ProjectExpected>;
}

const expected = fixtureJson<LegacyExpected>('legacy-expected.json');
const results = new Map<string, LegacyImportResult>();

function run(profileId: string): LegacyImportResult {
  const hit = results.get(profileId);
  if (hit) return hit;
  const result = importLegacy(readLegacyFile(profileId), { profileId, sourceFileId: profileId });
  results.set(profileId, result);
  return result;
}

function skipKey(reason: string, fields: readonly string[]): string {
  if (reason !== 'MISSING_MANDATORY') return reason;
  return `${reason}:${fields[0] === 'Date Submitted' ? 'dateSubmitted' : 'submittalRef'}`;
}

describe.skipIf(!Object.keys(LEGACY_FILES).some(legacyFileExists))('legacy logs (local files) reproduce legacy-expected.json', () => {
  for (const file of Object.values(expected.perFile)) {
    describe.skipIf(!legacyFileExists(file.profile))(`profile ${file.profile}`, () => {
      it('file totals: records, drawing rows, skipped, review, MEP, warnings', () => {
        const result = run(file.profile);
        expect(result.rejection).toBeNull();
        expect(result.summary.rowsImported).toBe(file.imported);
        expect(result.summary.drawingRows).toBe(file.drawingRows);
        expect(result.summary.mepExcluded).toBe(file.mepExcluded);
        expect(result.summary.rowsSkipped).toBe(file.rowsSkipped);
        expect(result.summary.rowsInReview).toBe(file.review);
        expect(result.summary.reviewSourceRows).toBe(file.reviewSourceRows);
        expect(result.review.every((r) => r.ref !== '' && r.missing.includes('Date Submitted'))).toBe(true);
        const recordKeys = new Set(result.records.map((r) => `${r.data.submittalRef.toLowerCase()}|${r.data.rev}`));
        // A Shop Drawing row held for review is never also imported (an MS log may hold both).
        const reviewedAndImported = result.profile?.logType === 'SD' ? result.review.filter((r) => recordKeys.has(`${r.ref.toLowerCase()}|${r.rev}`)) : [];
        expect(reviewedAndImported).toEqual([]);
        expect(countBy(result.skipped.map((s) => ({ code: skipKey(s.reason, s.fields) })))).toEqual(file.skipped);
        expect(result.summary.warningsByCode).toEqual(file.warnings);
      }, 120_000);
    });
  }

  for (const project of Object.values(expected.perProject)) {
    describe.skipIf(!project.profiles.every(legacyFileExists))(`${project.project} ${project.logType}`, () => {
      it('L / S / X, latest statuses, calculated KPIs and disciplines over all its files', () => {
        const rows: SubmittalRowData[] = project.profiles.flatMap((id) => run(id).records.map((r) => r.data));
        expect(rows).toHaveLength(project.imported);
        const settings = projectSettingsFromImport(BUILTIN_LISTS, project.reviewDays);
        const kpis = computeKpis(rows, settings, { today: TODAY });
        expect(kpis.revisionStates).toEqual(project.revisionStates);
        expect(kpis.statusCounts).toEqual(project.latestStatusCounts);
        const { tiles } = kpis;
        expect({
          total: tiles.total, approved: tiles.approved.count, underReview: tiles.underReview.count,
          reviseOrRejected: tiles.reviseOrRejected.count, overdue: tiles.overdue.count, lateVsPlan: tiles.lateVsPlan.count,
        }).toEqual({ ...project.kpis, approvalRate: undefined });
        expect(kpis.approvalRate ?? 0).toBeCloseTo(project.kpis.approvalRate, 3);
        const disciplines = Object.fromEntries(kpis.byDiscipline.filter((b) => b.total > 0).map((b) => [b.key.toUpperCase(), b.total]));
        expect(disciplines).toEqual(project.latestDisciplineCounts);
      }, 120_000);
    });
  }
});
