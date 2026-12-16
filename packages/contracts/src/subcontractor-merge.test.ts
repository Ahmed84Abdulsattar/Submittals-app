import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from './reference';
import { CreateSubcontractorMergeSchema, UndoSubcontractorMergeSchema } from './subcontractor-merge';

describe('subcontractor merge contracts (ADR-0015 A2)', () => {
  it('needs both names and a reason, and no other field', () => {
    const input = { from: ' Gulf Stl ', into: 'Gulf Steel', reason: ' Same trade licence ' };
    expect(CreateSubcontractorMergeSchema.parse(input)).toEqual({ from: 'Gulf Stl', into: 'Gulf Steel', reason: 'Same trade licence' });
    for (const wrong of [{ ...input, reason: '  ' }, { ...input, into: '' }, { ...input, toKey: 'x' }])
      expect(CreateSubcontractorMergeSchema.safeParse(wrong).success).toBe(false);
    expect(UndoSubcontractorMergeSchema.safeParse({}).success).toBe(false);
  });

  it('is for admins only', () => {
    const roles = Object.entries(ROLE_PERMISSIONS).filter(([, p]) => p.includes('subcontractors:merge'));
    expect(roles.map(([role]) => role)).toEqual(['ADMIN']);
  });
});
