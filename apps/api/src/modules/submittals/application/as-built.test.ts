import { SubmittalSchema } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { filterOptionsOf } from '../domain/filter-options';
import { revisionCounter, revisionKeyOf } from '../domain/revision-count';
import { viewRows } from '../domain/row-views';
import { storedRow, testSettings, TODAY } from '../domain/rows.fixture';
import { presentSubmittal } from './present-submittal';
import { registerSheets } from './register-sheets';

const SETTINGS = testSettings();

/** Rows of three logs that reuse the same Ref.: they never interact (the log type is part of the identity, ADR-0015). */
function mixedViews() {
  const rows = [
    storedRow({ logType: 'SD', submittalRef: 'R-1', location1: 'Podium', subcontractor: 'Al-Futtaim L.L.C.' }),
    storedRow({ logType: 'AB', submittalRef: 'R-1', location1: 'Tower', subcontractor: 'AL FUTTAIM LLC', clearCopy: 'N' }),
    storedRow({ logType: 'AB', submittalRef: 'R-2', rev: 1, location2: 'Level 3', subcontractor: 'Beta Co' }),
    storedRow({ logType: 'MS', submittalRef: 'R-1', subcontractor: 'Gamma' }),
  ];
  return { rows, views: viewRows(rows, [], SETTINGS, TODAY) };
}

describe('As Built rows (D41: exactly the Shop Drawing template)', () => {
  it('are presented with the Shop Drawing columns and logType AB, valid for the contract', () => {
    const { rows, views } = mixedViews();
    const counter = revisionCounter(rows.map(revisionKeyOf));
    const ab = views.filter((v) => v.stored.data.logType === 'AB').map((v) => presentSubmittal(v, SETTINGS, counter));
    expect(ab.map((s) => s.logType)).toEqual(['AB', 'AB']);
    for (const s of ab) expect(SubmittalSchema.safeParse(s).success).toBe(true);
    expect(ab[0]).toMatchObject({ location1: 'Tower', clearCopy: 'N', revisionCount: 1 });
    expect(ab.every((s) => s.revisionState === 'L')).toBe(true);
  });

  it('export to their own "AB Log" sheet with the Shop Drawing header', () => {
    const { rows, views } = mixedViews();
    const counter = revisionCounter(rows.map(revisionKeyOf));
    const sheets = registerSheets(views.map((v) => presentSubmittal(v, SETTINGS, counter)));
    expect(sheets.map((s) => s.name)).toEqual(['SD Log', 'MS Log', 'AB Log']);
    const [sd, , ab] = sheets;
    expect(ab?.header).toEqual(sd?.header);
    expect(ab?.rows).toHaveLength(2);
    expect(ab?.rows[0]?.slice(0, 2)).toEqual(['R-1', 0]);
  });

  it('give location filter options (SD template), and one option per normalised subcontractor (D42)', () => {
    const { views } = mixedViews();
    const ab = filterOptionsOf(views.filter((v) => v.stored.data.logType === 'AB'));
    expect(ab.location1).toEqual(['Tower']);
    expect(ab.location2).toEqual(['Level 3']);
    const all = filterOptionsOf(views);
    expect(all.subcontractors).toEqual(['Al-Futtaim L.L.C.', 'Beta Co', 'Gamma']);
    const ms = filterOptionsOf(views.filter((v) => v.stored.data.logType === 'MS'));
    expect(ms.location1).toEqual([]);
  });
});
