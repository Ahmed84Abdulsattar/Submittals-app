import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describeApiContract } from './suite';
import { HttpApiClient } from '../http-api-client';
import { cookieJarFetch, createAccount, loginAs } from './live-login';
import type { MsSampleExpected, SdSyntheticExpected } from './target';

/**
 * Runs the API contract suite against the real API. Started by scripts/dev/contract-live.mjs, which provides:
 * CONTRACT_API_URL (e.g. http://localhost:4001/api), CONTRACT_ADMIN_EMAIL and CONTRACT_ADMIN_PASSWORD (the first admin's
 * generated password, printed once by the seed), CONTRACT_REPORT_DATE (the day the API's clock shows).
 */
const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '')
    throw new Error(`${name} is not set; use pnpm test:contract:live.`);
  return value;
};

const baseUrl = required('CONTRACT_API_URL');
const domain = process.env['ALLOWED_EMAIL_DOMAIN'] ?? 'innovogroup.com';
// D61: must not contain the e-mail name (tm.contract@…, so not "contract").
const known = 'Harbour-Lantern-2026!';

const EXPECTED = fileURLToPath(
  new URL('../../../../../../docs/data/fixtures/ms-sample-expected.json', import.meta.url),
);
const expected = JSON.parse(await readFile(EXPECTED, 'utf8')) as MsSampleExpected;
const EXPECTED_SD = fileURLToPath(
  new URL('../../../../../../docs/data/fixtures/sd-synthetic-expected.json', import.meta.url),
);
const expectedShopDrawings = JSON.parse(await readFile(EXPECTED_SD, 'utf8')) as SdSyntheticExpected;

const admin = await loginAs(
  baseUrl,
  required('CONTRACT_ADMIN_EMAIL'),
  required('CONTRACT_ADMIN_PASSWORD'),
  known,
);
const account = (role: string, name: string) =>
  createAccount(baseUrl, admin, { email: `${role}.contract@${domain}`, name, role }, known);
const [tm, engineer, viewer] = [
  await account('TECHNICAL_MANAGER', 'Contract TM'),
  await account('ENGINEER', 'Contract Engineer'),
  await account('VIEWER', 'Contract Viewer'),
];

describeApiContract('live API', {
  baseUrl,
  reportDate: required('CONTRACT_REPORT_DATE'),
  expected,
  expectedShopDrawings,
  anonymous: () => new HttpApiClient(baseUrl, {}, cookieJarFetch()),
  roles: {
    admin: admin.headers,
    technicalManager: tm.headers,
    engineer: engineer.headers,
    viewer: viewer.headers,
  },
});
