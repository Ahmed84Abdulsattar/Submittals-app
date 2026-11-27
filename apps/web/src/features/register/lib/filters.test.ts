import { describe, expect, it } from 'vitest';
import { row } from '../test/harness';
import { describeField, displayField, fieldsOf } from './fields';
import { activeToggles, revisionFilter, revisionSelectValue, togglePatch } from './filters';
import { buildRegisterParams, hasActiveFilters, parseRegisterParams } from './url-state';

describe('revision state select', () => {
  it('maps the select to the filter and back', () => {
    expect(revisionFilter('')).toBeUndefined();
    expect(revisionFilter('S')).toEqual(['S']);
    expect(revisionFilter('ALL')).toEqual(['L', 'S', 'X']);
    expect(revisionSelectValue(undefined)).toBe('');
    expect(revisionSelectValue(['X'])).toBe('X');
    expect(revisionSelectValue(['L', 'S', 'X'])).toBe('ALL');
  });
});

describe('show toggles', () => {
  it('turns the checkboxes into filters and back', () => {
    expect(togglePatch(['overdue'])).toEqual({ overdue: true, includeRetired: undefined, includeRemoved: undefined });
    expect(activeToggles({ overdue: true, includeRemoved: true })).toEqual(['overdue', 'includeRemoved']);
  });
});

describe('url state for every filter', () => {
  it('round-trips the full filter set', () => {
    const search =
      'logType=AB&discipline=ARC&category=Doors&subcontractor=Acme&status=UR&revisionState=L,S&location1=Tower&from=2026-09-01&to=2026-09-30&overdue=true&includeRetired=true&q=door';
    const state = parseRegisterParams(new URLSearchParams(search));
    expect(state.query.revisionState).toEqual(['L', 'S']);
    expect(state.query.overdue).toBe(true);
    expect(buildRegisterParams(new URLSearchParams(), state).toString()).toBe(
      new URLSearchParams(search).toString(),
    );
  });

  it('counts date, toggle and list filters as active but not paging', () => {
    expect(hasActiveFilters({ logType: 'SD', from: '2026-09-01' })).toBe(true);
    expect(hasActiveFilters({ logType: 'SD', includeRetired: true })).toBe(true);
    expect(hasActiveFilters({ logType: 'SD', includeRetired: false, page: 3 })).toBe(false);
  });
});

describe('field list', () => {
  it('lists the Shop Drawing fields in template order and flags calculated ones', () => {
    const fields = fieldsOf(row({ location1: 'Tower A' }));
    const keys = fields.map((f) => f.key);
    expect(keys.indexOf('category')).toBeLessThan(keys.indexOf('location1'));
    expect(keys.indexOf('dateReturned')).toBeLessThan(keys.indexOf('overdueDays'));
    expect(fields.find((f) => f.key === 'status')).toBeUndefined();
    expect(fields.find((f) => f.key === 'daysUnderReview')?.calculated).toBe(true);
    expect(fields.find((f) => f.key === 'title')?.calculated).toBe(false);
  });

  it('describes a field by name and shows values as in Excel', () => {
    expect(describeField('SD', 'dateReturned')).toEqual({ label: 'Date returned', kind: 'date' });
    expect(describeField('MS', 'unknownField')).toEqual({ label: 'unknownField', kind: 'text' });
    expect(displayField('date', '2026-09-10')).toBe('10 Sep 2026');
    expect(displayField('count', 0)).toBe('0');
    expect(displayField('text', null)).toBe('-');
  });
});
