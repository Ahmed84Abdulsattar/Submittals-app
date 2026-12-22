import { describe, expect, it } from 'vitest';
import { isForeignKeyViolation } from './prisma-errors';

describe('isForeignKeyViolation', () => {
  it('is true for Prisma P2003 only', () => {
    expect(isForeignKeyViolation(Object.assign(new Error('fk'), { code: 'P2003' }))).toBe(true);
    expect(isForeignKeyViolation({ code: 'P2002' })).toBe(false);
    expect(isForeignKeyViolation(new Error('no code'))).toBe(false);
    expect(isForeignKeyViolation(null)).toBe(false);
    expect(isForeignKeyViolation('P2003')).toBe(false);
  });
});
