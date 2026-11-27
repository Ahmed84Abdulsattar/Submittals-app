// @vitest-environment node
import 'fake-indexeddb/auto';
import {
  DemoAccountListSchema,
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  checkPassword,
} from '@innovo/contracts';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHandlers } from './handlers';
import { MockDb } from './db';
import { createIndexedDbStore } from './store';

/** Account rules that need the clock or stored state the contract suite cannot reach (ADR-0013). */

const BASE = 'http://localhost:3000/api';
let clock = new Date('2026-10-19T09:00:00.000Z');
const store = createIndexedDbStore('test-accounts');
const server = setupServer(...createHandlers({ store, now: () => clock }));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const json = { 'content-type': 'application/json' };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { ...json, ...headers },
    body: JSON.stringify(body),
  });
const as = (id: string) => ({ 'x-mock-user': id });
const login = (email: string, password: string) => post('/auth/login', { email, password });

describe('demo accounts', () => {
  it('lists the seeded logins, and each one can sign in', async () => {
    const response = await fetch(`${BASE}/dev/demo-accounts`);
    const accounts = DemoAccountListSchema.parse(await response.json());
    expect(accounts.map((a) => a.role)).toEqual([
      'ADMIN',
      'TECHNICAL_MANAGER',
      'ENGINEER',
      'VIEWER',
    ]);
    for (const account of accounts) {
      expect((await login(account.email, account.password)).status).toBe(200);
      // D61: the demo passwords meet the password rule (no e-mail name in them).
      expect(checkPassword(account.password, { email: account.email }), account.email).toEqual([]);
    }
  });

  it('has no route that switches users without a password', async () => {
    // No handler exists any more: the mock server (onUnhandledFrame: 'error') refuses the request.
    await expect(post('/dev/session', { userId: 'u-admin' })).rejects.toThrow();
  });
});

describe('a temporary password must be changed first', () => {
  it('answers 403 PASSWORD_CHANGE_REQUIRED everywhere except /me, change-password and logout', async () => {
    const created = await post(
      '/users',
      { email: 'temp.user@innovogroup.com', name: 'Temp User', role: 'VIEWER' },
      as('u-admin'),
    );
    const { temporaryPassword } = (await created.json()) as { temporaryPassword: string };
    expect((await login('temp.user@innovogroup.com', temporaryPassword)).status).toBe(200);

    expect((await fetch(`${BASE}/me`)).status).toBe(200);
    for (const path of ['/projects', '/portfolio/projects']) {
      const response = await fetch(`${BASE}${path}`);
      expect(response.status, path).toBe(403);
      expect(((await response.json()) as { code: string }).code).toBe('PASSWORD_CHANGE_REQUIRED');
    }

    const changed = await post('/auth/change-password', {
      currentPassword: temporaryPassword,
      newPassword: 'A-brand-new-pass-1',
    });
    expect(changed.status).toBe(204);
    expect((await fetch(`${BASE}/projects`)).status).toBe(200);
    expect((await post('/auth/logout', {})).status).toBe(204);
  });
});

describe('the password rule (D61)', () => {
  it('refuses a weak new password with 422 PASSWORD_TOO_WEAK and the failed rules, as the API', async () => {
    const created = await post(
      '/users',
      { email: 'rule.check@innovogroup.com', name: 'Rule Check', role: 'VIEWER' },
      as('u-admin'),
    );
    const { temporaryPassword } = (await created.json()) as { temporaryPassword: string };
    expect(temporaryPassword).toMatch(/^[A-Za-z2-9!@#$%^&*\-_=+]{20}$/);
    expect(checkPassword(temporaryPassword, { email: 'rule.check@innovogroup.com' })).toEqual([]);
    await login('rule.check@innovogroup.com', temporaryPassword);
    const change = (newPassword: string) =>
      post('/auth/change-password', { currentPassword: temporaryPassword, newPassword });

    const weak = await change('abcdefgh');
    expect(weak.status).toBe(422);
    expect(await weak.json()).toMatchObject({
      code: 'PASSWORD_TOO_WEAK',
      failedRules: ['length', 'digit', 'special', 'notCommon'],
      errors: [
        {
          path: 'newPassword',
          code: 'PASSWORD_TOO_WEAK',
          message:
            'The password needs: at least 12 characters, a digit, a special character, not a common password',
        },
      ],
    });
    expect(await (await change('Password123!')).json()).toMatchObject({ failedRules: ['notCommon'] });
    expect(await (await change('Rule-Check-2026!')).json()).toMatchObject({
      failedRules: ['notEmailName'],
    });
    expect(await (await change(temporaryPassword)).json()).toMatchObject({
      failedRules: ['notCurrent'],
    });
    expect((await change('Strong-Lantern-2026#')).status).toBe(204);
  });
});

describe('lockout lasts 15 minutes', () => {
  const email = 'viewer@innovogroup.com';

  it('locks after repeated failures and unlocks by itself once the time has passed', async () => {
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect((await login(email, `wrong-${i}`)).status).toBe(401);
    }
    expect((await login(email, 'Demo-Victor-2026!')).status).toBe(423);

    clock = new Date(clock.getTime() + (LOCKOUT_MINUTES - 1) * 60_000);
    expect((await login(email, 'Demo-Victor-2026!')).status).toBe(423);

    clock = new Date(clock.getTime() + 2 * 60_000);
    expect((await login(email, 'Demo-Victor-2026!')).status).toBe(200);
  });

  it('starts counting from zero again after an unlock', async () => {
    await post('/auth/logout', {});
    expect((await login(email, 'wrong')).status).toBe(401);
    expect((await login(email, 'Demo-Victor-2026!')).status).toBe(200);
  });
});

describe('a held LEGACY_SWITCH run needs legacy:switch to decide', () => {
  it('refuses confirm and reject for an engineer, accepts reject from an admin', async () => {
    const db = new MockDb(store);
    const [project] = await db.projects();
    const runs = await db.all(project?.id ?? '', 'runs');
    const template = runs[0];
    expect(template).toBeDefined();
    const held = {
      ...template,
      id: 'held-run-1',
      status: 'NEEDS_CONFIRMATION' as const,
      holds: [{ code: 'LEGACY_SWITCH' as const, message: 'Switching', legacyRowsToRetire: 3 }],
    };
    await db.save(project?.id ?? '', 'runs', [...runs, held as (typeof runs)[number]]);

    const path = `/projects/${project?.id}/sync-runs/held-run-1`;
    expect((await post(`${path}/confirm`, {}, as('u-eng'))).status).toBe(403);
    expect((await post(`${path}/reject`, {}, as('u-eng'))).status).toBe(403);
    expect((await post(`${path}/reject`, {}, as('u-admin'))).status).toBe(200);
  });
});
