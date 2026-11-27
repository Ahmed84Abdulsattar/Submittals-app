// node --test scripts/dev  (root: pnpm test:scripts)
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { buildDevEnv, devDefaults } from './dev-env.mjs';

/** A throw-away repo root: the dev session secret is written to <root>/var. */
const ROOT = mkdtempSync(join(tmpdir(), 'innovo-dev-env-'));
after(() => rmSync(ROOT, { recursive: true, force: true }));

const URL = 'postgresql://dev:dev@127.0.0.1:54329/dev';

test('defaults fill only what the shell and .env leave unset', () => {
  const { env, defaulted } = buildDevEnv(
    { DATABASE_URL: 'postgresql://shell@db/x', PATH: '/bin' },
    { DATABASE_URL: 'postgresql://file@db/x', SMTP_HOST: 'relay.example', PORT: '' },
    devDefaults(ROOT, URL),
  );
  assert.equal(env.DATABASE_URL, 'postgresql://shell@db/x');
  assert.equal(env.SMTP_HOST, 'relay.example');
  assert.equal(env.PORT, '4000');
  assert.equal(env.SHAREPOINT_ENABLED, 'false');
  assert.equal(env.STORAGE_DRIVER, 'local');
  assert.ok(!defaulted.includes('DATABASE_URL'));
  assert.ok(defaulted.includes('SESSION_SECRET'));
});

test('the .env file beats the defaults', () => {
  const { env } = buildDevEnv({}, { DATABASE_URL: 'postgresql://file@db/x' }, devDefaults(ROOT, URL));
  assert.equal(env.DATABASE_URL, 'postgresql://file@db/x');
});

test('a random dev session secret of at least 32 characters, kept in var/ across restarts', () => {
  const a = devDefaults(ROOT, URL).SESSION_SECRET;
  const b = devDefaults(ROOT, URL).SESSION_SECRET;
  assert.ok(a.length >= 32);
  assert.equal(a, b);
  assert.equal(readFileSync(join(ROOT, 'var', 'dev-session-secret'), 'utf8'), a);
  const other = mkdtempSync(join(tmpdir(), 'innovo-dev-env-'));
  try {
    assert.notEqual(devDefaults(other, URL).SESSION_SECRET, a);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test('no SMTP and no SharePoint credentials are invented', () => {
  const { env } = buildDevEnv({}, {}, devDefaults(ROOT, URL));
  assert.equal(env.SMTP_HOST, undefined);
  assert.equal(env.SHAREPOINT_CLIENT_SECRET, undefined);
});

test('refuses to run with NODE_ENV=production', () => {
  assert.throws(() => buildDevEnv({ NODE_ENV: 'production' }, {}, devDefaults(ROOT, URL)), /development only/);
});
