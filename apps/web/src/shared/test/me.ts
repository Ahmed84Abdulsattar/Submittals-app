import type { Me, Permission } from '@innovo/contracts';

/** The signed-in caller of a component test: an admin of project p1 with exactly `permissions`; `over` changes the rest. */
export const meWith = (permissions: readonly Permission[], over: Partial<Me> = {}): Me => ({
  id: 'u1',
  name: 'Test user',
  email: 'user@innovogroup.com',
  role: 'ADMIN',
  permissions: [...permissions],
  projectIds: ['p1'],
  mustChangePassword: false,
  ...over,
});
