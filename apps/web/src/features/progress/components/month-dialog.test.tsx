import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MonthDialog } from './month-dialog';

afterEach(cleanup);

const props = { request: '2026-11', logType: 'SD', error: null, onCancel: vi.fn(), onReclose: vi.fn() } as const;

it('cannot be closed or changed while the re-close is on its way', () => {
  render(<MonthDialog {...props} pending />);
  expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBe('true');
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
  expect(screen.getByRole('textbox', { name: /Reason/ })).toHaveProperty('disabled', true);
});

it('can be cancelled and filled in otherwise', () => {
  render(<MonthDialog {...props} pending={false} />);
  expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBeNull();
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', false);
  expect(screen.getByRole('textbox', { name: /Reason/ })).toHaveProperty('disabled', false);
});
