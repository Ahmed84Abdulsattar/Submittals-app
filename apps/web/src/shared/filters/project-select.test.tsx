import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectSelect } from './project-select';

afterEach(cleanup);

const one = [{ value: 'p1', label: 'Alpha' }];
const two = [...one, { value: 'p2', label: 'Beta (pending)' }];

describe('ProjectSelect', () => {
  it('shows a disabled "No projects yet" select with no projects', () => {
    render(<ProjectSelect value="" options={[]} onChange={vi.fn()} />);
    const select = screen.getByLabelText('Project') as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(screen.getByText('No projects yet')).toBeTruthy();
  });

  it('shows the one project', () => {
    render(<ProjectSelect value="p1" options={one} onChange={vi.fn()} />);
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p1');
  });

  it('lists many projects, pending ones included, and reports a change', () => {
    const onChange = vi.fn();
    render(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    expect(screen.getByRole('option', { name: 'Beta (pending)' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p2' } });
    expect(onChange).toHaveBeenCalledWith('p2');
  });

  it('shows the choice at once, before the page follows, and the page’s value again once it changes (D55)', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    const select = () => screen.getByLabelText('Project') as HTMLSelectElement;
    fireEvent.change(select(), { target: { value: 'p2' } });
    rerender(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    expect(select().value).toBe('p2');
    rerender(<ProjectSelect value="p2" options={two} onChange={onChange} />);
    expect(select().value).toBe('p2');
    rerender(<ProjectSelect value="p1" options={two} onChange={onChange} />);
    expect(select().value).toBe('p1');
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
    expect(tile.previousElementSibling?.contains(screen.getByText('Project'))).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Project' }).className.split(' ')).toContain('ps-11');
    rerender(<ProjectSelect value="p2" options={options} onChange={vi.fn()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('i200');
    rerender(<ProjectSelect value="" allLabel="All projects" options={options} onChange={vi.fn()} />);
    expect(container.querySelector('.ui-thumb')).toBeNull();
  });

  it('shows a skeleton, not a select, while loading', () => {
    render(<ProjectSelect value="" options={[]} isLoading onChange={vi.fn()} />);
    expect(screen.getByRole('status', { name: 'Loading projects' })).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
