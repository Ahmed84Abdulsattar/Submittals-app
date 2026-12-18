import { screen } from '@testing-library/react';
import type { User } from '@innovo/contracts';
import { expect, it } from 'vitest';
import { renderWithSession } from '../session/test-utils';
import { initialsOf, usePossibleMembers } from '.';

const user = (id: string, overrides: Partial<User>): User => ({
  id,
  email: `${id}@innovogroup.com`,
  name: id,
  role: 'ENGINEER',
  status: 'ACTIVE',
  mustChangePassword: false,
  projectIds: [],
  ...overrides,
});

function Members() {
  return <p>{(usePossibleMembers().data ?? []).map((u) => u.name).join(', ')}</p>;
}

it('offers active accounts as members, without administrators and disabled accounts', async () => {
  const items = [user('Sara', {}), user('Amira', { role: 'ADMIN' }), user('Omar', { status: 'DISABLED' }), user('Vera', { role: 'VIEWER' })];
  renderWithSession(<Members />, { listUsers: () => Promise.resolve({ items }) });
  expect(await screen.findByText('Sara, Vera')).toBeTruthy();
});

it('takes the first letters of the first and last name', () => {
  expect(initialsOf('Amira de Admin')).toBe('AA');
  expect(initialsOf('  elena ')).toBe('E');
  expect(initialsOf(' ')).toBe('?');
});
