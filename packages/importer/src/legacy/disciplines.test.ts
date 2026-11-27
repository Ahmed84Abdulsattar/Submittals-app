import { computeKpis, UNIFIED_V1_DISCIPLINES } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { buildLegacyWorkbook, type LegacyFixtureRow } from '../fixtures/build-legacy';
import { BUILTIN_LISTS } from '../unified/lists';
import { projectSettingsFromImport } from '../unified/settings';
import { importLegacy } from './import-legacy';
import type { LegacyProfile } from './legacy-types';
import { normaliseDiscipline } from './normalise';
import { LEGACY_PROFILES } from './profiles';

const TODAY = '2026-10-19';
const D = UNIFIED_V1_DISCIPLINES;

describe('legacy discipline normalisation (legacy synonyms, then the reference variants)', () => {
  it.each([
    ['STR', 'STU'], [' st ', 'STU'], ['Structural', 'STU'], ['Arch.', 'ARC'], ['ar', 'ARC'], ['CIV', 'CIVIL'], ['Civil', 'CIVIL'],
    ['Façade', 'BMU'], ['FAC', 'BMU'], ['ID', 'INT'], ['FFE', 'INT'], ['VTR', 'VET'], ['LA-PUBLIC REALM', 'LAN'], ['IR-Zone 2', 'LAN'],
    ['General', 'GEN'], ['OT', 'OT'], ['ot', 'OT'],
  ])('%s -> %s', (raw, code) => {
    expect(normaliseDiscipline(raw, D)).toBe(code);
  });

  it('unknown values stay unresolved (counted as Others by the domain)', () => {
    expect(normaliseDiscipline('XAD', D)).toBeNull();
    expect(normaliseDiscipline('Arch/Structural', D)).toBeNull();
    expect(normaliseDiscipline(null, D)).toBeNull();
  });

  it('reference variants are data: a variant added to the set resolves', () => {
    const extended = D.map((d) => (d.code === 'ARC' ? { ...d, variants: ['AR', 'XAD'] } : d));
    expect(normaliseDiscipline('xad', extended)).toBe('ARC');
  });
});

describe('legacy import: every row ends in one of the 9 disciplines', () => {
  const profile = LEGACY_PROFILES.find((p) => p.id === 'legacy-i129-ms-v1') as LegacyProfile;
  const row = (ref: string, discipline: string | null): LegacyFixtureRow => ({
    submittalRef: ref, rev: 0, discipline, dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', status: 'A',
  });
  const result = importLegacy(
    buildLegacyWorkbook(profile, [row('M1', 'STR'), row('M2', 'VT'), row('M3', 'XYZ'), row('M4', null), row('M5', 'ot'), row('M6', 'ID')]),
    { profileId: profile.id, sourceFileId: 'f' },
  );

  it('maps variants, counts unknown and blank as Others', () => {
    const settings = projectSettingsFromImport(BUILTIN_LISTS, profile.suggestedReviewDays);
    const kpis = computeKpis(result.records.map((r) => r.data), settings, { today: TODAY });
    expect(Object.fromEntries(kpis.byDiscipline.filter((b) => b.total > 0).map((b) => [b.label, b.total]))).toEqual({ STU: 1, INT: 1, VET: 1, OT: 3 });
  });

  it('warns only for the unknown value, with its text', () => {
    const unknown = result.warnings.filter((w) => w.code === 'UNKNOWN_DISCIPLINE');
    expect(unknown.map((w) => w.message)).toEqual(["Discipline 'XYZ' is not in the list; counted as Others"]);
  });
});
