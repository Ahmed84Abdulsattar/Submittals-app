import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl, nextIndex } from './segmented-control';

const options = [
  { value: 'sd', label: 'SD' },
  { value: 'ms', label: 'MS', disabled: true },
  { value: 'both', label: 'Both' },
];

describe('SegmentedControl', () => {
  it('is a named radio group with one checked segment and a roving tab stop', () => {
    render(<SegmentedControl label="Log" options={options} defaultValue="sd" />);
    expect(screen.getByRole('radiogroup', { name: 'Log' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'SD' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'SD' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Both' })).toHaveAttribute('tabindex', '-1');
  });

  it('selects by click and reports the value', async () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="Log"
        options={options}
        defaultValue="sd"
        onValueChange={onValueChange}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Both' }));
    expect(onValueChange).toHaveBeenCalledWith('both');
    expect(screen.getByRole('radio', { name: 'Both' })).toBeChecked();
  });

  it('moves with the arrow keys, skipping disabled segments, and wraps', async () => {
    render(<SegmentedControl label="Log" options={options} defaultValue="sd" />);
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Both' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Both' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'SD' })).toBeChecked();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('radio', { name: 'Both' })).toBeChecked();
  });

  it('can be controlled', async () => {
    function Demo() {
      const [v, setV] = useState('both');
      return <SegmentedControl label="Log" options={options} value={v} onValueChange={setV} />;
    }
    render(<Demo />);
    expect(screen.getByRole('radio', { name: 'Both' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'SD' }));
    expect(screen.getByRole('radio', { name: 'SD' })).toBeChecked();
  });

  it('slides a transform-only thumb to the selected segment', () => {
    const { container } = render(<SegmentedControl label="Log" options={options} value="both" />);
    const thumb = container.querySelector<HTMLElement>('span[aria-hidden]');
    expect(thumb?.style.transform).toBe('translateX(200%)');
    expect(thumb).toHaveClass('ease-spring');
  });

  it('nextIndex skips disabled options', () => {
    expect(nextIndex(options, 0, 'ArrowRight')).toBe(2);
    expect(nextIndex(options, 2, 'ArrowLeft')).toBe(0);
    expect(nextIndex(options, 0, 'x')).toBe(-1);
  });

  it('fit="content" sizes segments to their labels and measures the thumb on the selected one', async () => {
    const user = userEvent.setup();
    render(<SegmentedControl label="View" fit="content" options={[{ value: 'a', label: 'Table' }, { value: 'b', label: 'Revisions' }]} />);
    const group = screen.getByRole('radiogroup', { name: 'View' });
    expect(group).toHaveAttribute('data-fit', 'content');
    expect(group.className).toContain('inline-flex');
    expect(screen.getByRole('radio', { name: 'Table' }).className).not.toContain('flex-1');
    const revisions = screen.getByRole('radio', { name: 'Revisions' });
    Object.defineProperty(revisions, 'offsetLeft', { value: 70, configurable: true });
    Object.defineProperty(revisions, 'offsetWidth', { value: 90, configurable: true });
    await user.click(revisions);
    const thumb = group.querySelector('span[aria-hidden="true"]') as HTMLElement;
    expect(thumb.style.inlineSize).toBe('90px');
    expect(thumb.style.transform).toContain('70px');
  });

  it('density="compact" with fullWidth shares the width with 12 px labels (three logs at 360 px, D45)', () => {
    render(
      <SegmentedControl label="Log" fit="content" fullWidth density="compact" options={[{ value: 'SD', label: 'Shop Drawings' }, { value: 'AB', label: 'As Built' }]} />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Log' });
    expect(group.className.split(' ')).toEqual(expect.arrayContaining(['flex', 'w-full']));
    expect(group.className).not.toContain('inline-flex');
    const segment = screen.getByRole('radio', { name: 'Shop Drawings' });
    expect(segment.className.split(' ')).toEqual(expect.arrayContaining(['text-xs', 'px-2', 'flex-1']));
    expect(segment.className).not.toContain('text-sm');
  });

  it('the thumb is the segment thumb, never the project thumbnail tile (D45)', () => {
    const { container } = render(<SegmentedControl label="Log" options={options} defaultValue="sd" />);
    const thumb = container.querySelector('span[aria-hidden="true"]');
    expect(thumb?.classList.contains('ui-segment-thumb')).toBe(true);
    expect(thumb?.classList.contains('ui-thumb')).toBe(false);
  });

  it('switches to the compact full-width fit when the labels spill out of their segments (D45, 360 px)', () => {
    const proto = HTMLButtonElement.prototype;
    Object.defineProperty(proto, 'scrollWidth', { configurable: true, get: () => 130 });
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => 96 });
    try {
      render(<SegmentedControl label="Log" options={[{ value: 'SD', label: 'Shop Drawings' }, { value: 'MS', label: 'Materials' }]} />);
      const group = screen.getByRole('radiogroup', { name: 'Log' });
      expect(group.hasAttribute('data-tight')).toBe(true);
      expect(group.getAttribute('data-fit')).toBe('content');
      expect(screen.getByRole('radio', { name: 'Shop Drawings' }).className).toContain('text-xs');
    } finally {
      delete (proto as unknown as Record<string, unknown>).scrollWidth;
      delete (proto as unknown as Record<string, unknown>).clientWidth;
    }
  });

  it('keeps the default fit when the labels fit', () => {
    render(<SegmentedControl label="Log" options={options} defaultValue="sd" />);
    const group = screen.getByRole('radiogroup', { name: 'Log' });
    expect(group.hasAttribute('data-tight')).toBe(false);
    expect(screen.getByRole('radio', { name: 'SD' }).className).toContain('text-sm');
  });
});
