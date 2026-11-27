import { describe, expect, it } from 'vitest';
import type { Cell, Grid } from '../sheet-reader';
import { projectNameAbove } from './project-name';

const grid = (rows: Cell[][]): Grid => ({ name: 'Log', rows, truncated: false });

describe('projectNameAbove (old-format logs)', () => {
  it('reads "Project Name: X" in one cell', () => {
    expect(projectNameAbove(grid([['Project Name: THE NEW DUBAI POLICE ACADEMY', null, 'SHOP DRAWING SUMMARY'], ['Ref']]), 2)).toBe(
      'THE NEW DUBAI POLICE ACADEMY',
    );
  });

  it('reads the value next to a bare label, without the leading project code', () => {
    const rows: Cell[][] = [[null], ['Project Name: ', 'i121-ELYSIAN MANSION at TILAL AL GHAF'], ['Ref']];
    expect(projectNameAbove(grid(rows), 3)).toBe('ELYSIAN MANSION at TILAL AL GHAF');
  });

  it('accepts spaced labels and "PROJECT:", and drops a trailing dash', () => {
    expect(projectNameAbove(grid([['Project Name        :   i121-ELYSIAN'], ['Ref']]), 2)).toBe('ELYSIAN');
    expect(projectNameAbove(grid([['PROJECT: THE ST. REGIS RESIDENCES'], ['Ref']]), 2)).toBe('THE ST. REGIS RESIDENCES');
    expect(projectNameAbove(grid([['Project Name: ii134 - DWC/BLD/501-00: PTB Modifications -'], ['Ref']]), 2)).toBe(
      'DWC/BLD/501-00: PTB Modifications',
    );
  });

  it('is null when the label is empty or absent, and never reads below the header', () => {
    expect(projectNameAbove(grid([['Project Name:', null, null, null, null, 'SUMMARY'], ['Ref']]), 2)).toBeNull();
    expect(projectNameAbove(grid([['PROJECT SUBMITTAL CONTROL WORKBOOK'], ['Ref']]), 2)).toBeNull();
    expect(projectNameAbove(grid([['Ref'], ['Project Name: Below']]), 1)).toBeNull();
  });
});
