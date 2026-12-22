import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentSearch } from '../test/navigation-mock';
import { approvedRow, msRow, pageOf, renderRegister, row } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe('register columns', () => {
  it('shows the same v4 columns for either log; template and custom columns stay in the drawer', async () => {
    const custom = row({ customFields: { 'Zone code': 'Z-4' }, location1: 'Tower A', drawingNo: 'A-101' });
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([custom])) }, 'logType=SD');
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    await within(table).findByText('SD-ARC-001');
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(headers).toEqual(['Submittal Ref. No.', 'Status', 'Title / description', 'Disc.', 'Submitted · Returned', 'Overdue', 'Open']);
    expect(within(table).queryByText('Z-4')).toBeNull();
    expect(within(table).queryByText('Tower A')).toBeNull();
    expect(within(table).queryByText(/%/)).toBeNull();
  });

  it('leads with Category and Subcontractor when a row has no title, instead of a dash over small text', async () => {
    const untitled = row({ title: null, category: '3.04 Tiling', subcontractor: 'Gulf Interiors Co.' });
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([untitled])) }, 'logType=SD');
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    const lead = await within(table).findByText('3.04 Tiling · Gulf Interiors Co.');
    expect(lead.hasAttribute('data-no-title')).toBe(true);
    expect(lead.className).not.toContain('text-xs');
  });

  it('puts Category and Subcontractor under the title while the table is narrow', async () => {
    const material = msRow({ category: 'Doors', subcontractor: 'Acme Joinery' });
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([material])) }, 'logType=MS');
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    expect(await within(table).findByText('Doors · Acme Joinery')).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: /Category/ })).toBeNull();
  });

  it('attaches the Rev to the Ref, and shows a revisions tag that does not open the drawer', async () => {
    const resubmitted = row({ rev: 2 });
    const listRevisions = vi.fn().mockResolvedValue({ items: [row({ id: 's0', rev: 0, revisionState: 'S' }), resubmitted] });
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([resubmitted, approvedRow])), listRevisions });
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    expect(await within(table).findByText('Rev 0')).toBeTruthy();
    const tag = within(table).getByRole('button', { name: /show revisions of SD-ARC-001$/ });
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(tag);
    expect(tag.getAttribute('aria-expanded')).toBe('true');
    expect(currentSearch().get('open')).toBeNull();
  });

  it('lists one log at a time, without a log column or a log tag by the Ref (D40)', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    await within(table).findByText('SD-ARC-001');
    expect(listSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD' });
    expect(within(table).queryByRole('columnheader', { name: /^Log/ })).toBeNull();
    expect(within(table).queryByText('SD')).toBeNull();
    expect(within(table).queryByRole('columnheader', { name: /Manufacturer/ })).toBeNull();
  });

  it('marks superseded, legacy and corrected rows in the reference cell as at most two icons', async () => {
    const rows = [row({ revisionState: 'S', source: 'LEGACY', correctedInApp: true, removedFromSource: true })];
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf(rows)) });
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    await within(table).findByText('SD-ARC-001');
    // Every marker is read out ...
    for (const word of ['Superseded', 'Corrected in app', 'Removed from file', 'Legacy']) {
      expect(within(table).getByText(word).className).toContain('sr-only');
    }
    // ... but only two show, as icons, and the rest are counted.
    const markers = within(table).getByTestId('row-markers');
    expect([...markers.querySelectorAll('[data-marker]')].map((m) => m.getAttribute('data-marker'))).toEqual(['S', 'corrected']);
    expect(markers.querySelectorAll('[data-marker] svg')).toHaveLength(2);
    expect(markers.textContent).toContain('+2');
  });
});
