import { describe, expect, it } from 'vitest';
import { ListSubcontractors } from './list-subcontractors';

const source = (names: string[]) => ({ distinctNames: () => Promise.resolve(names) });

describe('ListSubcontractors', () => {
  it('lists each subcontractor once, tidied and sorted', async () => {
    const names = await new ListSubcontractors(
      source(['  Zeta  Works ', 'alpha', 'Alpha', 'ALPHA ', '', '   ', 'Beta Co']),
    ).execute('p1');
    expect(names).toEqual(['alpha', 'Beta Co', 'Zeta Works']);
  });

  it('treats spellings that differ only in punctuation as one subcontractor (D42)', async () => {
    const names = await new ListSubcontractors(
      source(['Al-Futtaim Carillion L.L.C.', 'AL FUTTAIM CARILLION LLC', '...', '(none)']),
    ).execute('p1');
    expect(names).toEqual(['Al-Futtaim Carillion L.L.C.']);
  });

  it('is empty when the logs name nobody', async () => {
    expect(await new ListSubcontractors(source([])).execute('p1')).toEqual([]);
  });
});
