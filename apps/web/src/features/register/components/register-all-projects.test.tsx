import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOG_TYPES, type Project } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { projectMethods, summaryOf } from '@/shared/project/test-utils';
import { currentSearch } from '../test/navigation-mock';
import { TECHNICAL_MANAGER, approvedRow, msRow, pageOf, project, renderRegister, renderRegisterAll, row, sessionMethods } from '../test/harness';
import { pickProject, chosenProject, projectPicker } from '@/shared/filters/test-pick-project';
import { afterPaint } from '@/shared/navigation';
import { chooseOption } from '@/shared/test/choose-option';
import { buttonClass } from '@innovo/ui';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

const second: Project = { ...project, id: 'p2', code: 'i200', name: 'Project two' };
const otherRow = row({ id: 's9', projectId: 'p2', submittalRef: 'SD-ARC-900', title: 'Lobby ceiling' });
const twoProjects = () => projectMethods([project, second]);
const isOff = (button: HTMLElement): boolean => button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true';
const logRadio = (name: string) => within(screen.getByRole('radiogroup', { name: 'Log' })).getByRole('radio', { name });

describe('register on All projects (D49)', () => {
  it('opens on All projects with every visible project\'s rows and a Project column, never a remembered project', async () => {
    window.sessionStorage.setItem('innovo.project', 'p2');
    const listPortfolioSubmittals = vi.fn().mockResolvedValue(pageOf([row(), otherRow]));
    const listSubmittals = vi.fn();
    renderRegisterAll({ ...twoProjects(), listPortfolioSubmittals, listSubmittals });

    expect(await screen.findByText('SD-ARC-900')).toBeTruthy();
    expect(screen.getByText('SD-ARC-001')).toBeTruthy();
    expect(chosenProject()).toBe('');
    expect(projectPicker().value).toBe('All projects');
    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeTruthy();
    expect(screen.getByText('i128')).toBeTruthy();
    expect(screen.getByText('i200')).toBeTruthy();
    expect(listPortfolioSubmittals).toHaveBeenLastCalledWith({ logType: 'SD' });
    expect(listSubmittals).not.toHaveBeenCalled();
    expect(currentSearch().get('project')).toBeNull();
    expect(screen.getByTestId('register-total').textContent).toBe('2 submittals');
  });

  it('offers all three logs, Shop Drawings by default, and lists the chosen log', async () => {
    const listPortfolioSubmittals = vi.fn((query: { logType: string }) =>
      Promise.resolve(pageOf(query.logType === 'MS' ? [msRow()] : [row()])),
    );
    renderRegisterAll({ ...twoProjects(), listPortfolioSubmittals });
    await screen.findByText('SD-ARC-001');
    const log = within(screen.getByRole('radiogroup', { name: 'Log' }));
    expect(log.getAllByRole('radio').map((r) => r.textContent)).toEqual(LOG_TYPES.map(logTypeLabel));
    expect(logRadio('Shop Drawings').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(logRadio('Materials'));

    expect(await screen.findByText('MS-001')).toBeTruthy();
    expect(currentSearch().get('logType')).toBe('MS');
    expect(currentSearch().get('project')).toBeNull();
  });

  it('narrows to the chosen project and back to All projects, keeping the log in the URL', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([otherRow]));
    renderRegisterAll({ ...twoProjects(), listSubmittals }, 'logType=MS');

    await pickProject('p2');

    await waitFor(() => expect(listSubmittals).toHaveBeenLastCalledWith('p2', { logType: 'MS' }));
    expect(currentSearch().toString()).toBe('logType=MS&project=p2');
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: 'Project' })).toBeNull());

    await pickProject('');

    await waitFor(() => expect(currentSearch().toString()).toBe('logType=MS'));
    expect(await screen.findByRole('columnheader', { name: 'Project' })).toBeTruthy();
  });

  it('asks for the projects of the rows on the page only, however many projects there are', async () => {
    const many: Project[] = Array.from({ length: 100 }, (_, i) => ({ ...project, id: `p${100 + i}`, code: `i${100 + i}`, name: `Project ${100 + i}` }));
    const methods = projectMethods(many);
    const getProject = vi.fn(methods.getProject);
    const rows = [row({ projectId: 'p150' }), row({ id: 's2', projectId: 'p150', submittalRef: 'SD-ARC-002' }), row({ id: 's3', projectId: 'p199', submittalRef: 'SD-ARC-003' })];
    renderRegisterAll({ ...methods, getProject, listPortfolioSubmittals: () => Promise.resolve(pageOf(rows)) });

    expect(await screen.findByText('i199')).toBeTruthy();
    expect(screen.getAllByText('i150')).toHaveLength(2);
    // The first project is the one whose status list fills the Status filter.
    await waitFor(() => expect(getProject.mock.calls.map(([id]) => id).sort()).toEqual(['p100', 'p150', 'p199']));
  });

  it('keeps the status names of the filter when no row matches', async () => {
    renderRegisterAll({ ...twoProjects(), listPortfolioSubmittals: () => Promise.resolve(pageOf([])) }, 'status=B');
    expect(await screen.findByText('Approved as Noted (B)')).toBeTruthy();
  });

  it('opens a row in the drawer of its own project', async () => {
    const getSubmittal = vi.fn().mockResolvedValue(otherRow);
    renderRegisterAll({
      ...twoProjects(),
      listPortfolioSubmittals: () => Promise.resolve(pageOf([row(), otherRow])),
      getSubmittal,
    });
    fireEvent.click(await screen.findByText('Lobby ceiling'));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(getSubmittal).toHaveBeenCalledWith('p2', 's9');
    expect(currentSearch().get('open')).toBe('s9');
    expect(currentSearch().get('project')).toBeNull();
  });

  it('exports ONE project: the dialog asks which (Export off until chosen), with the log, filters and search', async () => {
    const clicks: string[] = [];
    URL.createObjectURL = vi.fn(() => 'blob:one');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function record(this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegisterAll({ ...twoProjects(), exportSubmittals }, 'status=B&q=ARC&page=2');
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export to Excel' });
    const exportButton = within(dialog).getByRole('button', { name: 'Export' });
    expect(isOff(exportButton)).toBe(true);
    expect(within(dialog).getByText('Choose a project to export.')).toBeTruthy();

    chooseOption(await within(dialog).findByRole('combobox', { name: 'Project' }), 'p2');
    await act(() => new Promise<void>((done) => afterPaint(done)));
    await waitFor(() => expect(isOff(within(dialog).getByRole('button', { name: 'Export' }))).toBe(false));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));

    await waitFor(() => expect(clicks).toEqual(['i200-SD-all.xlsx']));
    expect(exportSubmittals).toHaveBeenCalledWith('p2', { logType: 'SD', status: ['B'], q: 'ARC' });
    expect(chosenProject()).toBe('');
    click.mockRestore();
  });

  it('presets the project of the export when the register holds one project only', async () => {
    renderRegisterAll();
    await screen.findByText('SD-ARC-001');
    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export to Excel' });
    expect((await within(dialog).findByRole('combobox', { name: 'Project' })).getAttribute('data-value')).toBe('p1');
    expect(isOff(within(dialog).getByRole('button', { name: 'Export' }))).toBe(false);
  });

  it('keeps the project and status of a dashboard link ("Open these in the register")', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([approvedRow]));
    renderRegister({ listSubmittals }, 'project=p1&status=A,B');
    expect(await screen.findByText('SD-STR-002')).toBeTruthy();
    expect(listSubmittals).toHaveBeenLastCalledWith('p1', { logType: 'SD', status: ['A', 'B'] });
    expect(chosenProject()).toBe('p1');
  });
});

/** A browser with motion on whose IntersectionObserver never reports (a register taller than 5 windows never hits 20 %). */
function stubSilentObserver(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
}

describe('register first load (cold cache, no refresh)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the rows of All projects on the first render, never hidden behind a reveal-on-scroll', async () => {
    stubSilentObserver();
    renderRegisterAll();
    expect(await screen.findByText('SD-ARC-001')).toBeTruthy();
    expect(screen.getByText('SD-STR-002')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Submittal register' });
    expect(table.getAttribute('aria-busy')).not.toBe('true');
    expect(table.closest('[data-pending="true"]')).toBeNull();
    expect(screen.getByRole('search').closest('[data-pending="true"]')).toBeNull();
  });

  it('shows the rows of a project that has no Shop Drawing log, after the automatic switch to its log', async () => {
    const materials: Project = { ...project, id: 'p3', code: 'i125', name: 'Materials only' };
    const listSubmittals = vi.fn((_id: string, query: { logType: string }) =>
      Promise.resolve(pageOf(query.logType === 'MS' ? [msRow({ projectId: 'p3' })] : [])),
    );
    renderRegister(
      {
        ...projectMethods([project, materials]),
        listProjects: () =>
          Promise.resolve({ items: [summaryOf(project), { ...summaryOf(materials), logTypes: ['MS'] }] }),
        listSubmittals,
      },
      'project=p3',
    );

    expect(await screen.findByText('MS-001')).toBeTruthy();
    // A Materials-only project has no switch: its one log is stated as text (D53).
    expect(screen.getByRole('group', { name: 'Log' }).textContent).toContain('Materials');
    expect(listSubmittals).toHaveBeenLastCalledWith('p3', { logType: 'MS' });
  });
});

describe('the link to the corrections', () => {
  it('counts the conflicts of every project for the Technical Manager, and of the chosen one', async () => {
    const answer = (total: number) => vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 1, total, totalPages: total });
    const session = sessionMethods(TECHNICAL_MANAGER);
    renderRegisterAll({ ...session, listPortfolioCorrections: answer(4) });
    expect((await screen.findByRole('link', { name: 'Corrections, 4 conflicts' })).getAttribute('href')).toBe('/submittals/corrections');
    cleanup();
    renderRegister({ ...session, listCorrections: answer(1) });
    expect((await screen.findByRole('link', { name: 'Corrections, 1 conflict' })).getAttribute('href')).toBe('/submittals/corrections?project=p1');
  });

  it('is a plain link for who only reads', async () => {
    renderRegisterAll();
    const link = await screen.findByRole('link', { name: 'Corrections' });
    // A link that looks like the shared secondary button.
    expect(link.className).toBe(buttonClass('secondary'));
  });
});
