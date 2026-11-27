import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './data-table';

interface R {
  id: string;
  ref: string;
}
const rows: R[] = [
  { id: 'MAR!34', ref: 'ARC-0023' },
  { id: 'MAR!35', ref: 'ARC-0024' },
];

function Harness({ onAccept = () => undefined }: { onAccept?: (ids: readonly string[]) => void }) {
  const [ids, setIds] = useState<string[]>([]);
  return (
    <DataTable<R>
      caption="Rows to review"
      rows={rows}
      getRowId={(r) => r.id}
      onRowClick={() => undefined}
      columns={[{ id: 'ref', header: 'Ref', cell: (r) => r.ref }]}
      selection={{
        selectedIds: ids,
        onChange: setIds,
        rowLabel: (r) => `Select ${r.id}`,
        actions: (
          <button type="button" onClick={() => onAccept(ids)}>
            Accept
          </button>
        ),
      }}
    />
  );
}

describe('DataTable selection', () => {
  it('shows the action bar only after a selection, with the count', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(<Harness onAccept={onAccept} />);
    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Select MAR!34' }));
    const bar = screen.getByRole('region', { name: 'Selection' });
    expect(within(bar).getByText('1 selected')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Accept' }));
    expect(onAccept).toHaveBeenCalledWith(['MAR!34']);
    await user.click(within(bar).getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
  });

  it('selects the page from the header checkbox, indeterminate when some rows are', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const all = screen.getByRole('checkbox', { name: 'Select all rows on this page' });
    await user.click(screen.getByRole('checkbox', { name: 'Select MAR!35' }));
    expect(all).toHaveProperty('indeterminate', true);
    await user.click(all);
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await user.click(all);
    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
  });

  it('toggles a focused row with x without opening it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const row = screen.getByRole('checkbox', { name: 'Select MAR!34' }).closest('tr') as HTMLTableRowElement;
    row.focus();
    await user.keyboard('x');
    expect(screen.getByRole('checkbox', { name: 'Select MAR!34' })).toBeChecked();
    await user.keyboard('x');
    expect(screen.getByRole('checkbox', { name: 'Select MAR!34' })).not.toBeChecked();
  });
});
