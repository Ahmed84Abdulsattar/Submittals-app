import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { User } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { projectMethods } from '@/shared/project/test-utils';
import { meOf, renderWithSession } from '@/shared/session/test-utils';
import { UsersPage } from './components/users-page';

vi.mock('next/navigation', () => ({ usePathname: () => '/users', useRouter: () => ({ replace: vi.fn() }) }));
afterEach(cleanup);

const admin: User = { id: 'u1', email: 'admin@innovogroup.com', name: 'Amira Admin', role: 'ADMIN', status: 'ACTIVE', mustChangePassword: false, projectIds: [] };
const engineer: User = { ...admin, id: 'u2', email: 'engineer@innovogroup.com', name: 'Elena Engineer', role: 'ENGINEER', projectIds: ['p1'] };
const config = { allowLogEdits: true, sharepointConfigured: true, allowedEmailDomain: 'innovogroup.com', correctableFields: { SD: [], MS: [], AB: [] }, today: '2026-12-21', businessTimeZone: 'Asia/Dubai' };

function render(methods: Partial<ApiClient> = {}) {
  return renderWithSession(<UsersPage />, {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf('ADMIN')),
    getAppConfig: () => Promise.resolve(config),
    listUsers: () => Promise.resolve({ items: [admin, engineer] }),
    ...methods,
  });
}

/** Opens a row's "…" menu and picks an item. */
async function pick(name: string, item: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }));
}

describe('enabling from the row menu', () => {
  it('shows a spinner on the row while the enable is on its way (the menu has closed)', async () => {
    render({ updateUser: () => new Promise<never>(() => undefined), listUsers: () => Promise.resolve({ items: [admin, { ...engineer, status: 'DISABLED' }] }) });
    await pick('Elena Engineer', 'Enable');
    expect(await screen.findByRole('status', { name: 'Changing the status of Elena Engineer' })).toBeTruthy();
  });

  it('lets another row wait while one status change is on its way, so no change is dropped', async () => {
    const viewer: User = { ...engineer, id: 'u3', name: 'Vera Viewer', role: 'VIEWER', status: 'DISABLED' };
    const items = [admin, { ...engineer, status: 'DISABLED' as const }, viewer];
    render({ updateUser: () => new Promise<never>(() => undefined), listUsers: () => Promise.resolve({ items }) });
    await pick('Elena Engineer', 'Enable');
    await screen.findByRole('status', { name: 'Changing the status of Elena Engineer' });
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Vera Viewer' }));
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Enable' })).toHaveProperty('disabled', true);
  });
});
