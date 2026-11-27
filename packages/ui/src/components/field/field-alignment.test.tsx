import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DatePicker } from '../date-picker/date-picker';
import { Input } from '../input/input';
import { SegmentedControl } from '../segmented-control/segmented-control';
import { FilterRow } from '../filters/filter-bar';
import { Select } from '../select/select';
import { StatusKey } from '../status-key/status-key';

/**
 * D51 (c): every control in a toolbar row has the same geometry, so `items-end` lines up labels and bottoms:
 * wrapper = flex column, gap 6 px; child 1 = the 20 px label line; child 2 = the 44 px control; nothing after it.
 */
const has = (el: Element, cls: string) => el.className.split(/\s+/).includes(cls);

function expectRowGeometry(wrapper: HTMLElement) {
  expect(has(wrapper, 'flex') && has(wrapper, 'flex-col') && has(wrapper, 'gap-1.5')).toBe(true);
  expect(wrapper.children).toHaveLength(2);
  const [labelLine] = Array.from(wrapper.children);
  expect(labelLine && has(labelLine, 'h-5')).toBe(true);
}

const fieldOf = (control: HTMLElement) => control.closest('[class~="gap-1.5"]') as HTMLElement;

describe('toolbar control geometry (D51)', () => {
  it('Select, search Input and DatePicker: label line + one 44 px control, no empty message box under it', () => {
    render(
      <>
        <Select label="Project" options={[{ value: 'a', label: 'A' }]} />
        <Input label="Search" type="search" icon="search" />
        <DatePicker label="Due" />
      </>,
    );
    for (const control of [screen.getByLabelText('Project'), screen.getByRole('searchbox'), screen.getByLabelText('Due')]) {
      expect(has(control, 'min-h-11')).toBe(true);
      expectRowGeometry(fieldOf(control));
    }
  });

  it('SegmentedControl showLabel: the same label line, and a 44 px track (34 px segments + 4 px padding + 1 px edge)', () => {
    render(<SegmentedControl label="Log" showLabel options={[{ value: 'sd', label: 'SD' }, { value: 'ms', label: 'MS' }]} value="sd" onValueChange={() => undefined} />);
    const track = screen.getByRole('radiogroup', { name: 'Log' });
    expectRowGeometry(track.parentElement as HTMLElement);
    expect(has(track, 'p-1') && has(track, 'border')).toBe(true);
    for (const segment of screen.getAllByRole('radio')) expect(has(segment, 'min-h-[2.125rem]')).toBe(true);
  });

  it('still shows hints, errors and a reserved message slot when asked', () => {
    const { container, rerender } = render(<Input label="Ref" hint="e.g. SC-05" />);
    expect(screen.getByText('e.g. SC-05')).toBeInTheDocument();
    rerender(<Input label="Ref" error="Required" />);
    expect(screen.getByText('Required')).toBeInTheDocument();
    rerender(<Input label="Ref" reserveMessage />);
    expect(container.querySelector('.min-h-5')).not.toBeNull();
  });

  it('the Key pill is a 44 px control in a flex wrapper (no inline-block line gap under it)', () => {
    render(<StatusKey items={[{ code: 'A', description: 'Approved' }]} />);
    const key = screen.getByRole('button', { name: /Key/ });
    expect(has(key, 'min-h-11')).toBe(true);
    expect(has(key.parentElement as HTMLElement, 'inline-flex')).toBe(true);
  });

  it('FilterRow pushes the trailing group to the end by default, or keeps it after the fields', () => {
    const { container, rerender } = render(<FilterRow trailing={<button type="button">Filters</button>} />);
    const end = () => container.querySelector('[data-filter-end]') as HTMLElement;
    expect(has(end(), 'ms-auto')).toBe(true);
    rerender(<FilterRow trailingAt="after" trailing={<button type="button">Filters</button>} />);
    expect(has(end(), 'ms-auto')).toBe(false);
    expect(end().dataset.filterEnd).toBe('after');
  });
});
