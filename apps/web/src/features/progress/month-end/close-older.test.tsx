import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { resetUrl, navigationMock } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import type { ApiClient } from '@/shared/api';
import { CloseOlder } from './close-older';
import { chooseOption, chosenValue } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => navigationMock('/month-end'));
beforeEach(() => resetUrl());
afterEach(cleanup);

const tower = { id: 'p1', code: 'i128', name: 'Tower' };
const marina = { id: 'p2', code: 'i125', name: 'Marina' };
const month = (project: MonthAwaitingClose['project'], name: string, autoFreezeOn: string | null = null): MonthAwaitingClose => ({
  project,
  month: name,
  logTypes: ['SD'],
  autoFreezeOn,
});
const ITEMS = [month(tower, '2026-09', '2026-10-06'), month(tower, '2026-08'), month(tower, '2026-07'), month(tower, '2026-06'), month(marina, '2026-07')];

function show(items = ITEMS, projectId = 'p1') {
  const closeBaseline = vi.fn<ApiClient['closeBaseline']>(() => Promise.resolve({ months: ['2026-06', '2026-07'] }));
  renderScreen(<CloseOlder items={items} projectId={projectId} />, { closeBaseline });
  return closeBaseline;
}
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Close old months together' }));

describe('closing old months together', () => {
  it('lists the months it will close, never the one with its own draft, and needs a reason', async () => {
    const closeBaseline = show();
    open();
    const dialog = await screen.findByRole('dialog');
    const listed = () => within(within(dialog).getByRole('region', { name: 'Months that will be closed' })).getAllByRole('listitem').map((l) => l.textContent);
    expect(listed()).toEqual(['June 2026Shop Drawings', 'July 2026Shop Drawings', 'August 2026Shop Drawings']);
    chooseOption(within(dialog).getByLabelText(/Up to and including/), '2026-07');
    expect(listed()).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close 2 months' }));
    expect(closeBaseline).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), { target: { value: 'Before the app was used' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close 2 months' }));
    await waitFor(() => expect(closeBaseline).toHaveBeenCalledWith('p1', { upTo: '2026-07', reason: 'Before the app was used' }));
    expect(await screen.findByText('i128: 2 months closed')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves the month that ended last out at first: its report can still be written', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-16T08:00:00Z') });
    show();
    open();
    const dialog = await screen.findByRole('dialog');
    expect(chosenValue(within(dialog).getByLabelText(/Up to and including/))).toBe('2026-07');
    vi.useRealTimers();
  });

  it('cannot be closed or changed while the months are being closed', async () => {
    renderScreen(<CloseOlder items={ITEMS} projectId="p1" />, { closeBaseline: () => new Promise<never>(() => undefined) });
    open();
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Reason/ }), { target: { value: 'Before the app was used' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Close \d months$/ }));
    await waitFor(() => expect(dialog.getAttribute('aria-busy')).toBe('true'));
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveProperty('disabled', true);
  });

  it('is not offered when no project has several old months', () => {
    show([month(tower, '2026-09', '2026-10-06'), month(tower, '2026-08'), month(marina, '2026-07')]);
    expect(screen.queryByRole('button', { name: 'Close old months together' })).toBeNull();
  });
});
