import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { apiWrapper } from '@/shared/api/test-api';
import { configWith } from '../../test/harness';
import { ExportDialog } from './export-dialog';

afterEach(cleanup);

const wrapper = apiWrapper({ getAppConfig: () => Promise.resolve(configWith(true)) });
const show = (pending: boolean) =>
  render(
    <ExportDialog
      title="Export"
      project={{ kind: 'fixed', id: 'p1', label: 'i128 Tower' }}
      filters={[]}
      pending={pending}
      error={null}
      onExport={vi.fn()}
      onClose={vi.fn()}
    />,
    { wrapper },
  );

it('cannot be cancelled while the file is built: it would still download after the dialog had gone', () => {
  show(true);
  expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBe('true');
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
});

it('can be cancelled before the export starts', () => {
  show(false);
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', false);
});
