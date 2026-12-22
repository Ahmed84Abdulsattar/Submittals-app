import { describe, expect, it } from 'vitest';
import type { ProjectAdminRow } from '@innovo/contracts';
import { pageOf, sortProjects } from './project-sort';

const row = (code: string, over: Partial<ProjectAdminRow> = {}): ProjectAdminRow => ({
  id: code,
  code,
  name: `Project ${code}`,
  status: 'ACTIVE',
  files: { SD: null, MS: null, AB: null },
  submittals: { SD: 0, MS: 0, AB: 0 },
  rowsToReview: 0,
  lastImportAt: null,
  memberCount: 0,
  image: null,
  ...over,
});

const codes = (rows: readonly ProjectAdminRow[]) => rows.map((r) => r.code);

describe('sortProjects', () => {
  it('keeps the API order without a sort', () => {
    expect(codes(sortProjects([row('i130'), row('i12')], null, 'SD'))).toEqual(['i130', 'i12']);
  });

  it('sorts codes as people read them (i12 before i130), both ways', () => {
    const rows = [row('i130'), row('i12'), row('i9')];
    expect(codes(sortProjects(rows, { columnId: 'project', direction: 'asc' }, 'SD'))).toEqual(['i9', 'i12', 'i130']);
    expect(codes(sortProjects(rows, { columnId: 'project', direction: 'desc' }, 'SD'))).toEqual(['i130', 'i12', 'i9']);
  });

  it('sorts submittals of the log in view only', () => {
    const rows = [row('a', { submittals: { SD: 5, MS: 1, AB: 0 } }), row('b', { submittals: { SD: 1, MS: 9, AB: 0 } })];
    expect(codes(sortProjects(rows, { columnId: 'submittals', direction: 'desc' }, 'SD'))).toEqual(['a', 'b']);
    expect(codes(sortProjects(rows, { columnId: 'submittals', direction: 'desc' }, 'MS'))).toEqual(['b', 'a']);
  });

  it('puts never-imported projects first on the oldest-first import order, and keeps ties in API order', () => {
    const rows = [row('a', { lastImportAt: '2026-12-02T10:00:00Z' }), row('b'), row('c', { lastImportAt: '2026-11-01T10:00:00Z' }), row('d')];
    expect(codes(sortProjects(rows, { columnId: 'lastImport', direction: 'asc' }, 'SD'))).toEqual(['b', 'd', 'c', 'a']);
  });

  it('orders status Active, Pending, Archived', () => {
    const rows = [row('a', { status: 'ARCHIVED' }), row('b', { status: 'PENDING' }), row('c')];
    expect(codes(sortProjects(rows, { columnId: 'status', direction: 'asc' }, 'SD'))).toEqual(['c', 'b', 'a']);
  });
});

describe('pageOf', () => {
  it('cuts pages of the given size and falls back to the last page', () => {
    const rows = Array.from({ length: 120 }, (_, i) => i);
    expect(pageOf(rows, 1).rows).toHaveLength(50);
    expect(pageOf(rows, 3)).toEqual({ rows: rows.slice(100), page: 3 });
    expect(pageOf(rows, 9).page).toBe(3);
    expect(pageOf([], 2)).toEqual({ rows: [], page: 1 });
  });
});
