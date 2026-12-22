import { describe, expect, it } from 'vitest';
import { ConfigValidationError, loadConfig } from './load-config';
import { PRODUCTION } from './production.fixture';
import { entropyBits } from './production.rules';

type Raw = Record<string, string | undefined>;

const issuesOf = (raw: Raw): { variable: string; message: string }[] => {
  try {
    loadConfig(raw);
  } catch (error) {
    if (error instanceof ConfigValidationError) return [...error.issues];
    throw error;
  }
  return [];
};
const variablesOf = (raw: Raw): string[] => issuesOf(raw).map((i) => i.variable);

const SHAREPOINT_APP = {
  SHAREPOINT_ENABLED: 'true',
  SHAREPOINT_AUTH: 'app',
  SHAREPOINT_TENANT_ID: '00000000-0000-0000-0000-000000000001',
  SHAREPOINT_CLIENT_ID: '00000000-0000-0000-0000-000000000002',
  SHAREPOINT_CLIENT_SECRET: 'fake-client-secret',
  SHAREPOINT_SITE_URL: 'https://innovo.sharepoint.com/sites/Submittals',
  SHAREPOINT_SD_FOLDER: 'Logs/Shop Drawings',
  SHAREPOINT_MS_FOLDER: 'Logs/Materials',
};

describe('production configuration (D58)', () => {
  it('accepts a complete production environment, docs off and cookies Secure by default', () => {
    const config = loadConfig(PRODUCTION);
    expect(config.env).toBe('production');
    expect(config.http.docsEnabled).toBe(false);
    expect(config.auth.cookieSecure).toBe(true);
    expect(loadConfig({ ...PRODUCTION, API_DOCS_ENABLED: 'true' }).http.docsEnabled).toBe(true);
  });

  it('refuses placeholder and low-entropy session secrets', () => {
    const weak = ['change-me-change-me-change-me-change-me', 'a'.repeat(64), 'ab'.repeat(20)];
    for (const secret of weak) expect(variablesOf({ ...PRODUCTION, SESSION_SECRET: secret })).toEqual(['SESSION_SECRET']);
    expect(entropyBits('a'.repeat(64))).toBe(0);
    expect(entropyBits(PRODUCTION['SESSION_SECRET'] ?? '')).toBeGreaterThan(128);
  });

  it('requires https public origins', () => {
    expect(variablesOf({ ...PRODUCTION, ALLOWED_ORIGINS: '' })).toEqual(['ALLOWED_ORIGINS']);
    expect(variablesOf({ ...PRODUCTION, ALLOWED_ORIGINS: 'http://submittals.innovogroup.com' })).toEqual(['ALLOWED_ORIGINS']);
    expect(variablesOf({ ...PRODUCTION, ALLOWED_ORIGINS: 'https://localhost:3000' })).toEqual(['ALLOWED_ORIGINS']);
  });

  it('requires sslmode on Azure PostgreSQL and refuses the development database', () => {
    const azure = 'postgresql://app:Xk2p9QvR7tLm4Wz8@pg.postgres.database.azure.com:5432/db';
    expect(variablesOf({ ...PRODUCTION, DATABASE_URL: azure })).toEqual(['DATABASE_URL']);
    expect(variablesOf({ ...PRODUCTION, DATABASE_URL: `${azure}?sslmode=disable` })).toEqual(['DATABASE_URL']);
    expect(variablesOf({ ...PRODUCTION, DATABASE_URL: `${azure}?sslmode=verify-full` })).toEqual([]);
    const dev = 'postgresql://innovo:innovo@127.0.0.1:54329/innovo';
    expect(variablesOf({ ...PRODUCTION, DATABASE_URL: dev })).toEqual(['DATABASE_URL']);
    // On-premise (docker compose service "db") does not need TLS.
    const onPrem = 'postgresql://app:Xk2p9QvR7tLm4Wz8@db:5432/submittals';
    expect(variablesOf({ ...PRODUCTION, DATABASE_URL: onPrem })).toEqual([]);
  });

  it('checks the storage settings of the chosen driver', () => {
    const local = { ...PRODUCTION, STORAGE_DRIVER: 'local' };
    expect(variablesOf(local)).toEqual(['STORAGE_LOCAL_PATH']);
    expect(variablesOf({ ...local, STORAGE_LOCAL_PATH: '/data/storage' })).toEqual([]);
    const connection = 'AZURE_STORAGE_CONNECTION_STRING';
    expect(variablesOf({ ...PRODUCTION, [connection]: undefined })).toEqual([connection]);
    expect(variablesOf({ ...PRODUCTION, [connection]: 'AccountName=x' })).toEqual([connection]);
    const azurite = 'DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=a2V5';
    expect(variablesOf({ ...PRODUCTION, [connection]: azurite })).toEqual([connection]);
    expect(variablesOf({ ...PRODUCTION, AZURE_STORAGE_CONTAINER: 'Bad_Name' })).toEqual(['AZURE_STORAGE_CONTAINER']);
  });

  it('needs no mail settings: the app sends no e-mail (D62); a left-over SMTP_HOST is ignored', () => {
    expect(variablesOf(PRODUCTION)).toEqual([]);
    expect(loadConfig({ ...PRODUCTION, SMTP_HOST: 'smtp.office365.com' })).not.toHaveProperty('smtp');
  });

  it('requires the three folders incl. As Built for SharePoint app mode', () => {
    const app = { ...PRODUCTION, ...SHAREPOINT_APP };
    expect(variablesOf(app)).toEqual(['SHAREPOINT_AB_FOLDER']);
    const noSecret = { ...app, SHAREPOINT_CLIENT_SECRET: undefined, SHAREPOINT_AB_FOLDER: 'Logs/As Built' };
    expect(variablesOf(noSecret)).toEqual(['SHAREPOINT_CLIENT_SECRET']);
    const ok = loadConfig({ ...app, SHAREPOINT_AB_FOLDER: 'Logs/As Built' });
    expect(ok.sharepoint).toMatchObject({ enabled: true, auth: 'app', folders: { AB: 'Logs/As Built' } });
    // Outside production the As Built folder stays optional.
    expect(variablesOf({ ...app, NODE_ENV: 'development' })).toEqual([]);
  });

  it('refuses the delegated SharePoint sign-in in production: it lives in one process memory (ADR-0008 A5)', () => {
    const delegated = { ...PRODUCTION, ...SHAREPOINT_APP, SHAREPOINT_AB_FOLDER: 'Logs/As Built', SHAREPOINT_AUTH: 'delegated', SHAREPOINT_TOKEN_KEY: 'q3Vt8ZkP1mXa7RwL0cYb5NfH2sJd9GuE4oTi6KpB/Ml+Qx' };
    expect(variablesOf(delegated)).toEqual(['SHAREPOINT_AUTH']);
    expect(variablesOf({ ...delegated, NODE_ENV: 'development' })).toEqual([]);
    // SharePoint off: the auth mode is not used, so it is not checked.
    expect(variablesOf({ ...PRODUCTION, SHAREPOINT_AUTH: 'delegated' })).toEqual([]);
  });

  it('lists every problem at once and never prints a value', () => {
    const raw = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://innovo:innovo@localhost:54329/innovo',
      SESSION_SECRET: 'change-me-change-me-change-me-change-me',
    };
    const issues = issuesOf(raw);
    expect(issues.map((i) => i.variable)).toEqual([
      'SESSION_SECRET',
      'TRUST_PROXY',
      'ALLOWED_ORIGINS',
      'DATABASE_URL',
      'STORAGE_LOCAL_PATH',
    ]);
    const text = JSON.stringify(issues);
    expect(text).not.toContain('innovo:innovo');
    expect(text).not.toContain('change-me-change-me');
  });

  it('caps the absolute session lifetime at 24 h in production', () => {
    expect(loadConfig(PRODUCTION).auth.sessionAbsoluteHours).toBe(12);
    expect(variablesOf({ ...PRODUCTION, SESSION_ABSOLUTE_HOURS: '48' })).toEqual(['SESSION_ABSOLUTE_HOURS']);
    expect(variablesOf({ ...PRODUCTION, SESSION_ABSOLUTE_HOURS: '48', NODE_ENV: 'development' })).toEqual([]);
  });

  it('parses TRUST_PROXY as off, hops or a list', () => {
    const trust = (value: string) => loadConfig({ ...PRODUCTION, TRUST_PROXY: value }).http.trustProxy;
    expect(loadConfig({ ...PRODUCTION, NODE_ENV: 'development', TRUST_PROXY: 'false' }).http.trustProxy).toBe(false);
    expect(trust('true')).toBe(1);
    expect(trust('3')).toBe(3);
    expect(trust('loopback, 10.0.0.0/8')).toEqual(['loopback', '10.0.0.0/8']);
    expect(variablesOf({ ...PRODUCTION, TRUST_PROXY: 'everyone' })).toEqual(['TRUST_PROXY']);
    expect(variablesOf({ ...PRODUCTION, TRUST_PROXY: '50' })).toEqual(['TRUST_PROXY']);
  });

  it('requires TRUST_PROXY in production: behind the proxy every client would share one address', () => {
    for (const off of ['false', '0', '', undefined]) {
      const issues = issuesOf({ ...PRODUCTION, TRUST_PROXY: off });
      expect(issues.map((i) => i.variable), String(off)).toEqual(['TRUST_PROXY']);
      expect(issues[0]?.message).toMatch(/required in production/);
    }
    expect(variablesOf({ ...PRODUCTION, TRUST_PROXY: '1' })).toEqual([]);
    expect(variablesOf({ ...PRODUCTION, NODE_ENV: 'development', TRUST_PROXY: undefined })).toEqual([]);
  });
});
