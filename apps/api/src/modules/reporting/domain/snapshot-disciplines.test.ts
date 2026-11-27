import { defaultProjectSettings } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { currentDisciplineCode, withCurrentDiscipline, withCurrentDisciplineLabels } from './snapshot-disciplines';

const { disciplines } = defaultProjectSettings(14, 7);

describe('frozen discipline codes shown as current ones (D48 display only)', () => {
  it('resolves the old codes through the variants, "?" to Others, and keeps current codes', () => {
    const shown = ['STR', 'CIV', 'FAC', 'ID', 'VT', 'GEN', 'ARC', 'LAN', '?', 'STU'].map((c) => currentDisciplineCode(c, disciplines));
    expect(shown).toEqual(['STU', 'CIVIL', 'BMU', 'INT', 'VET', 'GEN', 'ARC', 'LAN', 'OT', 'STU']);
    expect(currentDisciplineCode('STR', [])).toBe('STR');
  });

  it('changes only the labels of the bars and the row discipline; keys and figures stay as frozen', () => {
    const kpis = { byDiscipline: [{ key: 'str', label: 'STR', total: 4 }], tiles: { total: 4 } };
    const shown = withCurrentDisciplineLabels(kpis, disciplines);
    expect(shown).toEqual({ byDiscipline: [{ key: 'str', label: 'STU', total: 4 }], tiles: { total: 4 } });
    expect(kpis.byDiscipline[0]?.label).toBe('STR');
    expect(withCurrentDiscipline({ discipline: 'FAC', rev: 1 }, disciplines)).toEqual({ discipline: 'BMU', rev: 1 });
    expect(withCurrentDiscipline({ discipline: null }, disciplines)).toEqual({ discipline: null });
  });
});
