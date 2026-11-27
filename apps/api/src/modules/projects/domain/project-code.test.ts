import { describe, expect, it } from 'vitest';
import { InvalidProjectCodeError } from './errors';
import { projectCodeKey } from '@innovo/domain';
import { validateProjectCode } from './project-code';

describe('project code rules', () => {
  it('trims and keeps the case as typed', () => {
    expect(validateProjectCode('  i128 ')).toBe('i128');
  });

  it('compares codes case-insensitively, like the lookup of cell C4', () => {
    expect(projectCodeKey(' I128 ')).toBe(projectCodeKey('i128'));
    expect(projectCodeKey('i128')).not.toBe(projectCodeKey('i129'));
  });

  it.each(['', '   ', 'xxx', 'IXXX', 'ixx', 'XX', 'has space', '-lead'])('refuses %j', (code) => {
    expect(() => validateProjectCode(code)).toThrow(InvalidProjectCodeError);
  });

  it('refuses a code over 40 characters but accepts one that merely contains x', () => {
    expect(() => validateProjectCode('a'.repeat(41))).toThrow(InvalidProjectCodeError);
    expect(validateProjectCode('x128')).toBe('x128');
    expect(validateProjectCode('ix1')).toBe('ix1');
  });
});
