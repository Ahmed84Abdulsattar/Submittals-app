import { describe, expect, it } from 'vitest';
import { row, unifiedSettings } from '../__tests__/builders';
import { subcontractorKey } from '../rules/subcontractor-key';
import { computeKpis } from './compute-kpis';
import { mergeSubcontractors } from './merge';
import type { IdentifiedProjectRows } from './subcontractor-types';
import { computeSubcontractorProfile, subcontractorDirectory } from './subcontractors';

const settings = unifiedSettings();
const today = '2026-11-20';
let n = 0;
const sub = (subcontractor: string | null, code: 'A' | 'C' | null, extra = {}) =>
  row({
    submittalRef: `R-${String(++n)}`,
    subcontractor,
    consultantCode: code,
    dateSubmitted: '2026-10-05',
    dateReturned: code === null ? null : '2026-11-02',
    ...extra,
  });

const p1: IdentifiedProjectRows = {
  projectId: 'p1',
  settings,
  rows: [sub('Al-Futtaim L.L.C.', 'A'), sub('AL FUTTAIM LLC', 'C'), sub('Beta Co', 'A')],
};
const p2: IdentifiedProjectRows = {
  projectId: 'p2',
  settings,
  rows: [
    sub('al futtaim llc', 'A'),
    sub('Al-Futtaim L.L.C.', null),
    sub(null, 'A'),
    sub('Al-Futtaim L.L.C.', 'A', { logType: 'MS' }),
  ],
};
const sdOnly = { today, filter: { logTypes: ['SD' as const] } };

describe('subcontractorKey (D42)', () => {
  it('ignores case, spaces and punctuation; blank and "(none)" are "(none)"', () => {
    expect(subcontractorKey('Al-Futtaim  L.L.C.')).toBe('alfuttaim');
    expect(subcontractorKey(' AL FUTTAIM LLC ')).toBe('alfuttaim');
    expect(subcontractorKey('alfuttaim')).toBe('alfuttaim');
    expect(subcontractorKey('Ｂｅｔａ & Co.')).toBe('beta');
    expect(subcontractorKey(null)).toBe('(none)');
    expect(subcontractorKey(' - ')).toBe('(none)');
    expect(subcontractorKey('(None)')).toBe('(none)');
  });

  it('links the same subcontractor written differently: "M/s" prefix and legal forms (Dec 2026)', () => {
    const abc = ['ABC', 'M/s ABC', 'M/S. ABC LLC', 'Messrs. ABC', 'ABC L.L.C', 'ABC Co.', 'ABC FZ-LLC', 'ABC W.L.L.', 'abc est.', 'ABC Company LLC'];
    expect(new Set(abc.map(subcontractorKey))).toEqual(new Set(['abc']));
    // Words that can tell two companies apart stay.
    expect(subcontractorKey('ABC Trading LLC')).toBe('abctrading');
    expect(subcontractorKey('ABC Contracting')).toBe('abccontracting');
    // A name made only of a legal form keeps it; a name containing the letters is untouched.
    expect(subcontractorKey('Company')).toBe('company');
    expect(subcontractorKey('Eco Build')).toBe('ecobuild');
    expect(subcontractorKey('Mss Engineering')).toBe('mssengineering');
    expect(subcontractorKey('MS Engineering')).toBe('msengineering');
    expect(subcontractorKey('M.S. Steel LLC')).toBe('mssteel');
    // Idempotent: a key maps to itself.
    for (const name of [...abc, 'Al-Futtaim Carillion L.L.C.']) expect(subcontractorKey(subcontractorKey(name))).toBe(subcontractorKey(name));
  });

  it('filters by name or key with the same rule', () => {
    const k = (s: string) =>
      computeKpis(p1.rows, settings, { today, filter: { subcontractors: [s] } }).tiles.total;
    expect(k('al-futtaim llc')).toBe(2);
    expect(k('alfuttaim')).toBe(2);
  });
});

describe('subcontractorDirectory', () => {
  it('groups spellings across projects, one log type, most frequent spelling first', () => {
    const list = subcontractorDirectory([p1, p2], sdOnly);
    const af = list.find((s) => s.key === 'alfuttaim');
    expect(af).toMatchObject({ total: 4, approved: 2, reviseOrRejected: 1, underReview: 1 });
    expect(af?.name).toBe('Al-Futtaim L.L.C.');
    expect(af?.aliases).toEqual(['Al-Futtaim L.L.C.', 'AL FUTTAIM LLC', 'al futtaim llc']);
    expect(af?.projectCount).toBe(2);
    expect(list.find((s) => s.key === '(none)')?.projectCount).toBe(1);
  });
});

describe('computeSubcontractorProfile', () => {
  it('returns totals, per-project KPIs side by side and monthly progress', () => {
    const p = computeSubcontractorProfile([p1, p2], 'AL-FUTTAIM llc', sdOnly);
    expect(p?.key).toBe('alfuttaim');
    expect(p?.tiles.total).toBe(4);
    expect(p?.tiles.approved).toEqual({ count: 2, rate: 0.5 });
    expect(p?.projects.map((x) => [x.projectId, x.kpis.total])).toEqual([
      ['p1', 2],
      ['p2', 2],
    ]);
    expect(p?.progressByProject.map((x) => x.projectId)).toEqual(['p1', 'p2']);
    const oct = p?.monthlyProgress.months.find((m) => m.month === '2026-10');
    expect(oct?.submitted).toBe(4);
  });

  it('is null for "(none)" and for a subcontractor without rows in the selection', () => {
    expect(computeSubcontractorProfile([p1, p2], '', sdOnly)).toBeNull();
    expect(computeSubcontractorProfile([p1, p2], 'Gamma', sdOnly)).toBeNull();
  });

  it('counts the selected log type only', () => {
    const ms = computeSubcontractorProfile([p1, p2], 'alfuttaim', {
      today,
      filter: { logTypes: ['MS'] },
    });
    expect(ms?.projects.map((x) => x.projectId)).toEqual(['p2']);
    expect(ms?.totals.total).toBe(1);
  });
});

describe('mergeSubcontractors', () => {
  it('re-keys snapshots frozen under older key rules from their spelling', () => {
    const base = { total: 1, approved: 1, underReview: 0, reviseOrRejected: 0, overdue: 0 };
    const merged = mergeSubcontractors([
      [{ ...base, key: 'al-futtaim llc', name: 'Al-Futtaim LLC', approvalRate: 1 }],
      [{ ...base, key: 'alfuttaimllc', name: 'Al Futtaim LLC', approvalRate: 1 }],
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.total).toBe(2);
    expect(merged[0]?.key).toBe('alfuttaim');
  });
});
