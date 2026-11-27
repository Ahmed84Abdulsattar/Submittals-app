import { describe, expect, it } from 'vitest';
import {
  isPlaceholderProjectCode,
  newProjectCodeProblem,
  normalizeProjectCode,
  projectCodeKey,
  sameProjectCode,
} from './project-code';

describe('Project Code rules', () => {
  it('normalises by trimming and keeps the case as entered', () => {
    expect(normalizeProjectCode('  i128 ')).toBe('i128');
    expect(normalizeProjectCode('I128')).toBe('I128');
  });

  it('compares codes case-insensitively after trimming', () => {
    expect(projectCodeKey(' I128 ')).toBe('i128');
    expect(sameProjectCode('i128', ' I128')).toBe(true);
    expect(sameProjectCode('i128', 'i129')).toBe(false);
  });

  it('says why a code cannot be registered by an admin', () => {
    expect(newProjectCodeProblem(' i128 ')).toBeNull();
    expect(newProjectCodeProblem('P-i120.v2_A')).toBeNull();
    expect(newProjectCodeProblem('   ')).toBe('BLANK');
    expect(newProjectCodeProblem('a'.repeat(41))).toBe('TOO_LONG');
    expect(newProjectCodeProblem('i 128')).toBe('FORMAT');
    expect(newProjectCodeProblem('-i128')).toBe('FORMAT');
    expect(newProjectCodeProblem('iXXX')).toBe('PLACEHOLDER');
  });

  it('recognises the template placeholder and nothing else', () => {
    for (const code of ['ixxx', 'iXXX', 'XXX', 'xx', ' ixxxx '])
      expect(isPlaceholderProjectCode(code)).toBe(true);
    for (const code of ['i128', 'x', 'ix', 'i1xx', 'Xavier', ''])
      expect(isPlaceholderProjectCode(code)).toBe(false);
  });
});
