import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentSearch } from '../test/navigation-mock';
import { projectMethods } from '@/shared/project/test-utils';
import { LOG_TYPES, listParam } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { approvedRow, filterOptions, msRow, pageOf, project, renderRegister, row } from '../test/harness';
import { chosenProject, pickProject } from '@/shared/filters/test-pick-project';
import { chooseOption, chosenValue } from '@/shared/test/choose-option';

const LOG_LABELS = LOG_TYPES.map(logTypeLabel);

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

const lastQuery = (fn: ReturnType<typeof vi.fn>) => fn.mock.lastCall?.[1];

async function ready(): Promise<void> {
  await screen.findByText('SD-ARC-001');
}

/** The panel behind "Filters (n)" starts closed unless the URL already carries panel filters. */
function openPanel(): void {
  const toggle = screen.getByRole('button', { name: /^Filters/ });
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
}

describe('filters', () => {
  it('offers the project picker and the shared filters next to the register ones', async () => {
    renderRegister();
    await ready();
    openPanel();
    for (const label of ['Project', 'Discipline', 'Search', 'Status', 'Revisions']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    const log = within(screen.getByRole('radiogroup', { name: 'Log' }));
    expect(log.getAllByRole('radio').map((r) => r.textContent)).toEqual(LOG_LABELS);
    expect(log.getByRole('radio', { name: 'Shop Drawings' }).getAttribute('aria-checked')).toBe('true');
    expect(log.queryByRole('radio', { name: 'Both logs' })).toBeNull();
  });

  it('filters by subcontractor and category and keeps them in the URL', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await ready();
    openPanel();

    chooseOption(screen.getByLabelText('Subcontractor'), 'Acme Facades');
    chooseOption(screen.getByLabelText('Category'), 'Doors');

    await waitFor(() =>
      expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', subcontractor: ['Acme Facades'], category: ['Doors'] }),
    );
    expect(currentSearch().get('subcontractor')).toBe('Acme Facades');
  });

  it('keeps a value with a comma as one filter', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    const getFilterOptions = () => Promise.resolve({ ...filterOptions, categories: ['Doors, windows'] });
    renderRegister({ listSubmittals, getFilterOptions }, new URLSearchParams({ logType: 'SD', category: listParam(['Doors, windows']) }).toString());
    await ready();

    expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', category: ['Doors, windows'] });
    expect(screen.getByRole('button', { name: /^Remove.*Doors, windows/ })).toBeTruthy();
    // The chip would join two values the same way; the field holds one value.
    expect(chosenValue(screen.getByLabelText('Category'))).toBe('Doors, windows');
  });

  it('filters by Date Submitted range', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await ready();

    fireEvent.change(screen.getByLabelText('Submitted from'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('Submitted to'), { target: { value: '2026-09-30' } });

    await waitFor(() => expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', from: '2026-09-01', to: '2026-09-30' }));
  });

  it('shows superseded revisions and legacy history on request', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await ready();
    openPanel();

    chooseOption(screen.getByLabelText('Revisions'), 'ALL');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include legacy history' }));

    await waitFor(() =>
      expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', revisionState: ['L', 'S', 'X'], includeRetired: true }),
    );
    expect(currentSearch().get('includeRetired')).toBe('true');
  });

  it('reads filters that other screens link with, and clears all of them but the log', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals }, 'logType=MS&status=UR&overdue=true&includeRetired=true&subcontractor=Acme%20Facades');
    await ready();
    expect(listSubmittals).toHaveBeenCalledWith('p1', {
      logType: 'MS',
      status: ['UR'],
      subcontractor: ['Acme Facades'],
      overdue: true,
      includeRetired: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(lastQuery(listSubmittals)).toEqual({ logType: 'MS' }));
    expect(currentSearch().toString()).toBe('project=p1&logType=MS');
  });

  it('filters correctly from a Subcontractors tab link', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals }, 'project=p1&subcontractor=Acme%20Facades&group=Architectural&location2=Block%20A');
    await ready();
    expect(listSubmittals).toHaveBeenCalledWith('p1', {
      logType: 'SD',
      subcontractor: ['Acme Facades'],
      group: ['Architectural'],
      location2: ['Block A'],
    });
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeTruthy();
  });

  it('filters by Location 1 for Shop Drawings only', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await ready();
    openPanel();
    chooseOption(screen.getByLabelText('Location 1'), 'Tower A');
    await waitFor(() => expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', location1: ['Tower A'] }));
  });

  it('hides Location 1 for the Material log', async () => {
    renderRegister({}, 'logType=MS');
    await ready();
    openPanel();
    expect(screen.queryByLabelText('Location 1')).toBeNull();
  });

  it('keeps both changes when the project and then the log are changed at once', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    const second = { ...project, id: 'p2', name: 'Project two' };
    renderRegister({ ...projectMethods([project, second]), listSubmittals });
    await ready();

    await pickProject('p2');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Log' })).getByRole('radio', { name: 'Materials' }));

    await waitFor(() => expect(listSubmittals).toHaveBeenLastCalledWith('p2', { logType: 'MS' }));
    expect(currentSearch().get('project')).toBe('p2');
    expect(currentSearch().get('logType')).toBe('MS');
    expect(window.sessionStorage.getItem('innovo.project')).toBe('p2');
    await waitFor(() => expect(screen.getAllByText('Project two').length).toBeGreaterThan(0));
    expect(chosenProject()).toBe('p2');
  });

  it('keeps the rows of the previous project on screen, busy and not openable, until the new project loads (D55)', async () => {
    const second = { ...project, id: 'p2', name: 'Project two' };
    const listSubmittals = vi.fn((projectId: string) =>
      projectId === 'p1' ? Promise.resolve(pageOf([row()])) : new Promise<never>(() => undefined),
    );
    renderRegister({ ...projectMethods([project, second]), listSubmittals });
    await ready();

    await pickProject('p2');

    const table = await screen.findByRole('table', { name: 'Submittal register' });
    await waitFor(() => expect(table.closest('[aria-busy="true"]')).not.toBeNull());
    fireEvent.click(screen.getByText('SD-ARC-001'));
    expect(currentSearch().get('open')).toBeNull();
    expect(currentSearch().get('project')).toBe('p2');
  });

  it('offers one Clear filters button when only a register filter is set', async () => {
    renderRegister({}, 'status=UR');
    await ready();
    expect(screen.getAllByRole('button', { name: 'Clear filters' })).toHaveLength(1);
  });
});

describe('compact filter bar', () => {
  it('keeps project, log, dates and search in the row and the rest behind "Filters (n)"', async () => {
    renderRegister();
    await ready();
    const toggle = screen.getByRole('button', { name: 'Filters' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel?.getAttribute('data-open')).toBe('false');
    for (const label of ['Project', 'Submitted from', 'Search']) {
      expect(panel?.contains(screen.getByLabelText(label))).toBe(false);
    }
    expect(panel?.contains(screen.getByRole('radiogroup', { name: 'Log' }))).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel?.getAttribute('data-open')).toBe('true');
    expect(panel?.contains(screen.getByLabelText('Status'))).toBe(true);
  });

  it('counts panel filters, shows removable chips and opens the panel for a linked view', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals }, 'status=UR&subcontractor=Acme%20Facades&overdue=true');
    await ready();
    expect(screen.getByRole('button', { name: 'Filters (3)' }).getAttribute('aria-expanded')).toBe('true');
    const chips = within(screen.getByRole('list', { name: 'Active filters' }));
    expect(chips.getByText('Acme Facades')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Subcontractor: Acme Facades' }));
    await waitFor(() => expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', status: ['UR'], overdue: true }));
    expect(currentSearch().get('subcontractor')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Show: Overdue only' }));
    await waitFor(() => expect(lastQuery(listSubmittals)).toEqual({ logType: 'SD', status: ['UR'] }));
  });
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
    expect(await within(table).findByText('R0')).toBeTruthy();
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

  it('marks superseded, legacy and corrected rows in the reference cell', async () => {
    const rows = [row({ revisionState: 'S', source: 'LEGACY', correctedInApp: true, removedFromSource: true })];
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf(rows)) });
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    await within(table).findByText('SD-ARC-001');
    expect(within(table).getByText('S Superseded')).toBeTruthy();
    expect(within(table).getByText('Legacy')).toBeTruthy();
    expect(within(table).getByText('Corrected in app')).toBeTruthy();
    expect(within(table).getByText('Removed from file')).toBeTruthy();
  });
});

describe('export with the full filter set', () => {
  it('sends every filter but not the paging, through the export dialog', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['x']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderRegister({ exportSubmittals }, 'logType=SD&subcontractor=Acme%20Facades&includeRetired=true&page=2');
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export to Excel' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));

    await waitFor(() =>
      expect(exportSubmittals).toHaveBeenCalledWith('p1', {
        logType: 'SD',
        subcontractor: ['Acme Facades'],
        includeRetired: true,
      }),
    );
    vi.restoreAllMocks();
  });
});
