import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useFirstRows } from './use-first-rows';

afterEach(cleanup);

function List({ count }: { count: number }) {
  const { shown, toggle } = useFirstRows(Array.from({ length: count }, (_, i) => `row ${i + 1}`));
  return (
    <>
      <ul>
        {shown.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {toggle}
    </>
  );
}

describe('useFirstRows', () => {
  it('shows ten rows, then all of them, then ten again', () => {
    render(<List count={12} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 12' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    const fewer = screen.getByRole('button', { name: 'Show fewer' });
    expect(fewer.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(fewer);
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
  });

  it('has no button when every row is shown', () => {
    render(<List count={10} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
