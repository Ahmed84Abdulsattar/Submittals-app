import { describe, expect, it } from 'vitest';
import { ListSubcontractors } from './list-subcontractors';
import { MemoryMerges } from './merges.fixture';

const list = (names: string[], merges = new MemoryMerges()) =>
  new ListSubcontractors({ distinctNames: () => Promise.resolve(names) }, merges).execute('p1');

describe('ListSubcontractors', () => {
  it('lists each subcontractor once, tidied and sorted', async () => {
    const names = await list(['  Zeta  Works ', 'alpha', 'Alpha', 'ALPHA ', '', '   ', 'Beta Co']);
    expect(names).toEqual(['alpha', 'Beta Co', 'Zeta Works']);
  });

  it('treats spellings that differ only in punctuation as one subcontractor (D42)', async () => {
    const names = await list(['Al-Futtaim Carillion L.L.C.', 'AL FUTTAIM CARILLION LLC', '...', '(none)']);
    expect(names).toEqual(['Al-Futtaim Carillion L.L.C.']);
  });

  it('lists names an admin merged once, under the chosen name (ADR-0015 A2)', async () => {
    const merges = new MemoryMerges();
    await merges.create({ fromKey: 'gulfstl', fromName: 'Gulf Stl', toKey: 'gulfsteel', toName: 'Gulf Steel', reason: 'r', mergedById: 'a' });
    expect(await list(['GULF STL', 'Gulf Steel LLC', 'Alpha'], merges)).toEqual(['Alpha', 'Gulf Steel']);
  });

  it('is empty when the logs name nobody', async () => {
    expect(await list([])).toEqual([]);
  });
});
