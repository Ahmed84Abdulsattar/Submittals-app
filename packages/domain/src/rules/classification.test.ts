import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import { classificationOf } from './classification';

const lists = unifiedSettings();

describe('classificationOf', () => {
  it('derives discipline and group from the SD category, case- and space-insensitively', () => {
    const result = classificationOf(row({ category: ' 3.05 stone &  solid surface ' }), lists);
    expect(result).toEqual({
      classification: {
        discipline: 'ARC',
        category: '3.05 Stone & Solid Surface',
        group: '3. Fit-out & ID',
        groupCode: 'I',
      },
      warnings: [],
      unresolvedDiscipline: null,
    });
  });

  it('derives the MS category, group and discipline from the material item', () => {
    const ms = row({ logType: 'MS', materialItem: 'Damp-Proof Course' });
    expect(classificationOf(ms, lists).classification.discipline).toBe('STU');
    expect(classificationOf(ms, lists).classification.group).toBe('1. Structure');
  });

  it('gives "?" (discipline OT) and UNKNOWN_CATEGORY / UNKNOWN_MATERIAL_ITEM for values outside the Lists', () => {
    const sd = classificationOf(row({ category: 'Foundations & Piles' }), lists);
    expect(sd.classification).toEqual({
      discipline: 'OT',
      category: '?',
      group: '?',
      groupCode: null,
    });
    expect(sd.warnings).toEqual(['UNKNOWN_CATEGORY']);
    const ms = classificationOf(row({ logType: 'MS', materialItem: 'Unobtainium' }), lists);
    expect(ms.warnings).toEqual(['UNKNOWN_MATERIAL_ITEM']);
  });

  it('falls back to the legacy source discipline when no category gives one', () => {
    const legacy = row({ logType: 'MS', source: 'LEGACY', sourceDiscipline: 'str' });
    expect(classificationOf(legacy, lists).classification.discipline).toBe('STU');
    const unknown = classificationOf(row({ source: 'LEGACY', sourceDiscipline: 'XX' }), lists);
    expect(unknown.classification.discipline).toBe('OT');
    expect(unknown.warnings).toEqual(['UNKNOWN_CATEGORY', 'UNKNOWN_DISCIPLINE']);
  });

  it('maps a category default discipline written as a variant to its canonical code (D48)', () => {
    const custom = {
      ...lists,
      categories: [{ name: 'Lifts', group: '5. VT', groupCode: 'V', defaultDiscipline: ' vtr ' }],
    };
    expect(classificationOf(row({ category: 'Lifts' }), custom)).toEqual({
      classification: { discipline: 'VET', category: 'Lifts', group: '5. VT', groupCode: 'V' },
      warnings: [],
      unresolvedDiscipline: null,
    });
  });

  it('counts a category default discipline nobody knows as OT with UNKNOWN_DISCIPLINE (D48)', () => {
    const custom = {
      ...lists,
      categories: [{ name: 'Pools', group: '9. Misc', groupCode: 'M', defaultDiscipline: 'POOL' }],
    };
    const result = classificationOf(row({ category: 'Pools' }), custom);
    expect(result.classification.discipline).toBe('OT');
    expect(result.warnings).toEqual(['UNKNOWN_DISCIPLINE']);
    expect(result.unresolvedDiscipline).toBe('POOL');
  });
});
