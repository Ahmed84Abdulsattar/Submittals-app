import { computeKpis, UNIFIED_V1_DISCIPLINES, type DisciplineDefinition } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { importUnified } from './import-unified';
import { BUILTIN_LISTS } from './lists';
import type { ReferenceLists } from './lists-types';
import { UNIFIED_MS_V1, UNIFIED_SD_V1 } from './profiles';
import { projectSettingsFromImport } from './settings';
import { buildUnifiedWorkbook, type FixtureRow } from './write-workbook';

const TODAY = '2026-10-19';
const HEADER = {
  name: 'Test', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7,
};
const row = (ref: string, category: string): FixtureRow => ({
  fields: { submittalRef: ref, rev: 0, category, dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', consultantCode: 'A', overdueDays: null },
});

/** Template Lists with three categories re-pointed: a variant in another case, a code nothing knows, and spaces around one. */
const LISTS: ReferenceLists = {
  ...BUILTIN_LISTS,
  categories: BUILTIN_LISTS.categories.map((c) => {
    if (c.name.startsWith('1.04')) return { ...c, defaultDiscipline: 'st' };
    if (c.name.startsWith('3.09')) return { ...c, defaultDiscipline: 'XYZ' };
    if (c.name.startsWith('2.01')) return { ...c, defaultDiscipline: '  vtr ' };
    return c;
  }),
};

function run(disciplines?: readonly DisciplineDefinition[]) {
  const rows = [row('R1', '1.04 Concrete Works'), row('R2', '3.09 Joinery'), row('R3', '2.01 Curtain Wall, Windows & Glazing'), row('R4', '5.01 Infrastructure & Utilities'), row('R5', 'Not a category')];
  const bytes = buildUnifiedWorkbook({ profile: UNIFIED_SD_V1, header: HEADER, rows, lists: LISTS });
  return importUnified(bytes, { reportDate: TODAY, ...(disciplines === undefined ? {} : { disciplines }) });
}

function disciplinesOf(result: ReturnType<typeof run>, disciplines = UNIFIED_V1_DISCIPLINES): Record<string, number> {
  const settings = projectSettingsFromImport(result.lists, { rev0: 14, resubmission: 7 }, undefined, disciplines);
  const kpis = computeKpis(result.records.map((r) => r.data), settings, { today: TODAY });
  return Object.fromEntries(kpis.byDiscipline.filter((b) => b.total > 0).map((b) => [b.label, b.total]));
}

describe('D48: disciplines resolved through the reference variants (ADR-0017)', () => {
  it('maps Default Disciplines of the Lists to the canonical codes, unknown and blank to Others', () => {
    const result = run();
    expect(disciplinesOf(result)).toEqual({ STU: 1, OT: 2, VET: 1, CIVIL: 1 });
  });

  it('warns once per row whose discipline does not resolve, with the value, and once per value on the Lists', () => {
    const result = run();
    const unknown = result.warnings.filter((w) => w.code === 'UNKNOWN_DISCIPLINE');
    expect(unknown.map((w) => [w.row, w.field, w.message])).toEqual([[11, 'discipline', "Discipline 'XYZ' is not in the list; counted as Others"]]);
    expect(result.warnings.filter((w) => w.code === 'UNKNOWN_CATEGORY').map((w) => w.row)).toEqual([14]);
    const lists = result.fileWarnings.filter((w) => w.code === 'UNKNOWN_DEFAULT_DISCIPLINE');
    expect(lists.map((w) => [w.names, w.message])).toEqual([[['3.09 Joinery'], "Lists: Default Discipline 'XYZ' (3.09 Joinery) is not in the list; counted as Others"]]);
  });

  it('the template Lists (old codes GEN STR CIV ARC FAC ID VT LAN) resolve completely: no warning', () => {
    const bytes = buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: HEADER, rows: [] });
    const result = importUnified(bytes, { reportDate: TODAY });
    expect(result.fileWarnings.filter((w) => w.code === 'UNKNOWN_DEFAULT_DISCIPLINE')).toEqual([]);
  });

  it('variants come from the reference data passed in, not from the importer', () => {
    const extended = UNIFIED_V1_DISCIPLINES.map((d) => (d.code === 'INT' ? { ...d, variants: [...(d.variants ?? []), 'xyz'] } : d));
    const result = run(extended);
    expect(result.warnings.filter((w) => w.code === 'UNKNOWN_DISCIPLINE')).toEqual([]);
    expect(result.fileWarnings.filter((w) => w.code === 'UNKNOWN_DEFAULT_DISCIPLINE')).toEqual([]);
    expect(disciplinesOf(result, extended)).toEqual({ STU: 1, INT: 1, VET: 1, CIVIL: 1, OT: 1 });
  });

  it('project settings carry the canonical set with variants, not the file\'s own Discipline table', () => {
    const settings = projectSettingsFromImport(BUILTIN_LISTS, { rev0: 14, resubmission: 7 });
    expect(settings.disciplines.map((d) => d.code)).toEqual(['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT']);
    expect(settings.disciplines.find((d) => d.code === 'STU')?.variants).toEqual(['STR', 'ST']);
  });
});
