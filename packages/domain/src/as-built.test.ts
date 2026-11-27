import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from './__tests__/builders';
import { LOG_TYPES, templateKindOf, usesShopDrawingTemplate } from './codes';
import { computeKpis } from './kpi/compute-kpis';
import { evaluateRow } from './evaluate/evaluate-rows';
import { matchesFilter } from './evaluate/filter';
import { hasLocations } from './project';
import { classificationOf } from './rules/classification';
import { revisionStatesOf } from './rules/revision';
import { rowKeyOf } from './rules/row-key';
import { clearCopyReminder, reviewPeriodOf } from './rules/timing';
import { CORRECTABLE_FIELDS, isCorrectableField } from './submittal';

/** As Built = the Shop Drawing template and rules, its own log (ADR-0015, D41). */
const settings = unifiedSettings(14, 7);
const today = '2026-11-20';

describe('As Built log type (ADR-0015)', () => {
  it('is a third log type in the SD template family', () => {
    expect(LOG_TYPES).toEqual(['SD', 'MS', 'AB']);
    expect(templateKindOf('AB')).toBe('SD');
    expect(templateKindOf('MS')).toBe('MS');
    expect(usesShopDrawingTemplate('AB')).toBe(true);
    expect(usesShopDrawingTemplate('MS')).toBe(false);
    expect(hasLocations('AB')).toBe(true);
  });

  it('classifies AB rows from the Category column, like SD', () => {
    const ab = row({ logType: 'AB', category: '1.04 Concrete Works' });
    expect(classificationOf(ab, settings).classification.discipline).toBe('STU');
    const unknown = classificationOf(row({ logType: 'AB', category: 'Nope' }), settings);
    expect(unknown.warnings).toContain('UNKNOWN_CATEGORY');
  });

  it('uses the project review days and the clear-copy reminder like SD', () => {
    expect(reviewPeriodOf(row({ logType: 'AB', rev: 0 }), settings)).toBe(14);
    expect(reviewPeriodOf(row({ logType: 'AB', rev: 2 }), settings)).toBe(7);
    expect(clearCopyReminder(row({ logType: 'AB' }), 'B', true)).toBe(true);
    expect(clearCopyReminder(row({ logType: 'AB', clearCopy: 'y' }), 'B', true)).toBe(false);
  });

  it('allows the SD correctable fields', () => {
    expect(CORRECTABLE_FIELDS.AB).toEqual(CORRECTABLE_FIELDS.SD);
    expect(isCorrectableField('AB', 'location2')).toBe(true);
    expect(isCorrectableField('AB', 'materialItem')).toBe(false);
  });

  it('keeps AB apart from SD: identity, L/S/X and KPIs per log type', () => {
    const sd = row({
      submittalRef: 'R-1',
      rev: 0,
      consultantCode: 'A',
      dateSubmitted: '2026-10-01',
    });
    const ab = row({ ...sd, logType: 'AB', rev: 1, consultantCode: 'C' });
    expect(rowKeyOf(sd)).not.toBe(rowKeyOf(ab));
    expect(revisionStatesOf([sd, ab])).toEqual(['L', 'L']);
    const only = (logType: 'SD' | 'AB') =>
      computeKpis([sd, ab], settings, { today, filter: { logTypes: [logType] } }).tiles;
    expect(only('SD').approved).toEqual({ count: 1, rate: 1 });
    expect(only('AB').reviseOrRejected).toEqual({ count: 1, rate: 1 });
  });

  it('matches location filters and fills Location 2 bars for AB rows', () => {
    const ab = row({ logType: 'AB', location2: 'Tower A', dateSubmitted: '2026-10-01' });
    expect(matchesFilter(evaluateRow(ab, 'L', settings, today), { location2: ['tower a'] })).toBe(
      true,
    );
    const k = computeKpis([ab], settings, { today, filter: { logTypes: ['AB'] } });
    expect(k.byLocation2.map((b) => b.label)).toEqual(['Tower A']);
  });
});
