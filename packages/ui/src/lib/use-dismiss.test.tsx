import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Select } from '../components/select/select';
import { useDismiss } from './use-dismiss';

const months = [
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
];

function Popover() {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), root);
  return (
    <div ref={root}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Compare
      </button>
      {open && <Select label="With" options={months} value={month} onValueChange={setMonth} />}
    </div>
  );
}

const openIt = () => {
  render(<Popover />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
  return screen.getByRole('combobox', { name: 'With' });
};

describe('useDismiss', () => {
  it('closes on a press outside and on Escape, which gives the focus back to the button', () => {
    openIt();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveFocus();
  });

  it('a dropdown list opened inside belongs to it, although it is drawn at the end of the page', () => {
    const field = openIt();
    fireEvent.click(field);
    const option = screen.getByRole('option', { name: 'November' });
    fireEvent.pointerDown(option);
    fireEvent.click(option);
    expect(screen.getByRole('combobox', { name: 'With' })).toHaveAttribute('data-value', '11');
  });
});
