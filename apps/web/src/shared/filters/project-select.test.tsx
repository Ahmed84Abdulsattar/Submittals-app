import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSelect } from './project-select';
import { chosenProject, pickProject, projectPicker, typeInPicker } from './test-pick-project';

afterEach(cleanup);

const one = [{ value: 'p1', label: 'Alpha' }];
const two = [...one, { value: 'p2', label: 'Beta (pending)' }];

describe('ProjectSelect', () => {
  it('shows a disabled "No projects yet" picker with no projects', () => {
    render(<ProjectSelect value="" options={[]} onChange={vi.fn()} />);
    expect(projectPicker().disabled).toBe(true);
    expect(projectPicker().placeholder).toBe('No projects yet');
  });

  it('shows the one project', () => {
    render(<ProjectSelect value="p1" options={one} onChange={vi.fn()} />);
    expect(chosenProject()).toBe('p1');
    expect(projectPicker().value).toBe('Alpha');
  });

  it('lists many projects, pending ones included, and reports a change', async () => {
    const onChange = vi.fn();
    render(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    fireEvent.click(projectPicker());
    expect(screen.getByRole('option', { name: 'Beta (pending)' })).toBeTruthy();
    await pickProject('p2');
    expect(onChange).toHaveBeenCalledWith('p2');
  });

  it('finds a project by typing its code or a word of its name', async () => {
    const onChange = vi.fn();
    const coded = [
      { value: 'p1', label: 'Elysian Mansion', thumb: { code: 'i121', image: null } },
      { value: 'p2', label: 'Dubai Police Academy', thumb: { code: 'i128', image: null } },
    ];
    render(<ProjectSelect value="" allLabel="All projects" options={coded} onChange={onChange} />);
    typeInPicker('i128');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['i128 Dubai Police Academy']);
    typeInPicker('mansion');
    fireEvent.keyDown(projectPicker(), { key: 'Enter' });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('p1'));
  });

  it('shows the choice at once, before the page follows, and the page’s value again once it changes (D55)', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    await pickProject('p2');
    rerender(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    expect(chosenProject()).toBe('p2');
    rerender(<ProjectSelect value="p2" options={two} onChange={onChange} />);
    expect(chosenProject()).toBe('p2');
    rerender(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    expect(chosenProject()).toBe('p1');
  });

  it('shows the chosen project’s photo thumbnail inside the select, none for all projects (D43)', () => {
    const image = {
      url: '/api/projects/p1/image?size=banner&v=1',
      thumbUrl: '/api/projects/p1/image?size=thumb&v=1',
      focalX: 0.5,
      focalY: 0.25,
      width: 1600,
      height: 900,
      updatedAt: '2026-11-23T09:00:00.000Z',
    };
    const options = [
      { value: 'p1', label: 'Alpha', thumb: { code: 'i128', image } },
      { value: 'p2', label: 'Beta', thumb: { code: 'i200', image: null } },
    ];
    const { container, rerender } = render(<ProjectSelect value="p1" options={options} onChange={vi.fn()} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe(image.thumbUrl);
    // D53: inside the trigger as a leading tile; the label starts at the control's edge (thumb after the field).
    const tile = container.querySelector('[data-selected-thumb]') as HTMLElement;
    expect(tile.className.split(' ')).toEqual(expect.arrayContaining(['absolute', 'start-2', 'bottom-2', 'pointer-events-none']));
    expect(tile.previousElementSibling).toBe(screen.getByRole('combobox', { name: 'Project' }));
    expect(screen.getByRole('combobox', { name: 'Project' }).className.split(' ')).toContain('ps-11');
    rerender(<ProjectSelect value="p2" options={options} onChange={vi.fn()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('i200');
    rerender(<ProjectSelect value="" allLabel="All projects" options={options} onChange={vi.fn()} />);
    expect(container.querySelector('.ui-thumb')).toBeNull();
  });

  it('keeps the field in place while the projects load: off, busy and saying so', () => {
    render(<ProjectSelect value="" options={[]} isLoading onChange={vi.fn()} />);
    const field = screen.getByRole<HTMLInputElement>('combobox', { name: 'Project' });
    expect(field.disabled).toBe(true);
    expect(field.getAttribute('aria-busy')).toBe('true');
    expect(field.placeholder).toBe('Loading projects');
  });
});
