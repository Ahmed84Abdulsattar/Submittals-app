// @vitest-environment node
import 'fake-indexeddb/auto';
import { HealthResponseSchema } from '@innovo/contracts';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHandlers } from './handlers';
import { createIndexedDbStore } from './store';

const server = setupServer(...createHandlers({ store: createIndexedDbStore('test-handlers') }));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

describe('mock API handlers', () => {
  it('GET /api/health answers with the health contract', async () => {
    const response = await fetch('http://localhost:3000/api/health');
    expect(response.status).toBe(200);
    expect(HealthResponseSchema.parse(await response.json())).toEqual({ status: 'ok' });
  });

  it('answers 401 before anybody logged in, and the x-mock-user header bypasses the session', async () => {
    const anonymous = await fetch('http://localhost:3000/api/me');
    expect(anonymous.status).toBe(401);
    const asAdmin = await fetch('http://localhost:3000/api/me', {
      headers: { 'x-mock-user': 'u-admin' },
    });
    expect(asAdmin.status).toBe(200);
  });

  it('opens the session on login', async () => {
    const login = await fetch('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'viewer@innovogroup.com', password: 'Demo-Victor-2026!' }),
    });
    expect(login.status).toBe(200);
    const me = await fetch('http://localhost:3000/api/me');
    expect(((await me.json()) as { role: string }).role).toBe('VIEWER');
  });
});
