import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from '../input/input';
import { TypeToArm, armProgress } from './type-to-arm';

describe('TypeToArm', () => {
  it('fills 1 / n per correct character and stops at the first wrong one', () => {
    expect(armProgress('', 'i150')).toBe(0);
    expect(armProgress('i1', 'i150')).toBe(0.5);
    expect(armProgress('i9', 'i150')).toBe(0.25);
    expect(armProgress('i150', 'i150')).toBe(1);
    expect(armProgress('i1500', 'i150')).toBe(0.75);
  });

  it('is disabled with "Type i150 to delete" until the code is typed, then "Delete i150"', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    function Harness() {
      const [typed, setTyped] = useState('');
      return (
        <>
          <Input label="Project code" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <TypeToArm code="i150" typed={typed} onConfirm={onConfirm} />
        </>
      );
    }
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Type i150 to delete' })).toBeDisabled();
    await user.type(screen.getByLabelText('Project code'), 'i15');
    expect(screen.getByRole('button', { name: 'Type i150 to delete' })).toHaveStyle({ '--arm': '0.75' });
    await user.type(screen.getByLabelText('Project code'), '0');
    await user.click(screen.getByRole('button', { name: 'Delete i150' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
