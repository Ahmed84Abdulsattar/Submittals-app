import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRegister } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

const downloads: string[] = [];

beforeEach(() => {
  downloads.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:register');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('export', () => {
  it('downloads the register with the current filters but without paging', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegister({ exportSubmittals }, 'status=B&page=2');
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(exportSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD', status: ['B'] });
    expect(downloads[0]).toMatch(/^submittals-i128-sd-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:register');
  });

  it('tells the user when the export fails', async () => {
    renderRegister({ exportSubmittals: () => Promise.reject(new Error('boom')) });
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));

    expect(await screen.findByText('Export failed')).toBeTruthy();
    expect(downloads).toHaveLength(0);
  });
});
