import { describe, expect, it } from 'vitest';
import { matchesText } from './matches-text';

describe('matchesText', () => {
  it('finds every typed word in any of the texts, whatever the case and accents', () => {
    expect(matchesText('I128', 'i128', 'Tower Residences')).toBe(true);
    expect(matchesText('tower i12', 'i128', 'Tower Residences')).toBe(true);
    expect(matchesText('hotel', 'i130', 'Hôtel du Parc')).toBe(true);
    expect(matchesText('tower palm', 'i128', 'Tower Residences')).toBe(false);
  });

  it('matches everything while nothing is typed', () => {
    expect(matchesText('  ', 'i128')).toBe(true);
    expect(matchesText('')).toBe(true);
  });
});
