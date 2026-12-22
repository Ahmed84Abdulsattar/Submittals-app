import type { APIResponse, Locator, Page } from '@playwright/test';
import { expect, projectIdOf } from './helpers';
import type { UploadFile } from './workbooks';

/** The CSRF cookie the API sets at sign-in: the secure name in production, the plain one over http (e2e). */
const CSRF_COOKIES = ['__Host-innovo_csrf', 'innovo_csrf'];

interface WriteOptions {
  readonly data?: unknown;
  readonly file?: UploadFile;
}

/**
 * A write to the API as the signed-in browser sends it (session cookie, CSRF token, same Origin). Used to check that
 * the server itself refuses what the page does not offer, and to prepare data the browser checks do not cover.
 */
export async function apiWrite(page: Page, path: string, options: WriteOptions = {}): Promise<APIResponse> {
  const cookies = await page.context().cookies();
  const csrf = CSRF_COOKIES.map((name) => cookies.find((c) => c.name === name)?.value).find((value) => value !== undefined);
  // Without the token the API refuses every write (CSRF_TOKEN_INVALID), which would hide what the check is about.
  if (csrf === undefined) throw new Error(`No CSRF cookie (${CSRF_COOKIES.join(' or ')}): sign in before writing to the API`);
  const headers = { 'x-csrf-token': decodeURIComponent(csrf), origin: new URL(page.url()).origin };
  if (options.file !== undefined) return page.request.post(`/api${path}`, { headers, multipart: { file: options.file } });
  return page.request.post(`/api${path}`, { headers, data: options.data ?? {} });
}

/** The API refused the write for the caller's role: 403 FORBIDDEN, and not because of the CSRF token. */
export async function expectRoleRefused(response: APIResponse): Promise<void> {
  expect(response.status()).toBe(403);
  const body = (await response.json()) as { code?: string; errors?: { code?: string }[] };
  expect(body.code).toBe('FORBIDDEN');
  expect((body.errors ?? []).map((e) => e.code)).not.toContain('CSRF_TOKEN_INVALID');
}

interface Analysis {
  readonly outcome: string;
  readonly uploadId: string;
  readonly message?: string;
  readonly sheets?: readonly { name: string; headerRow: number; proposed: Record<string, string> }[];
}

/** Imports an old-format Material log through the API (ADR-0011) and waits until its rows count. */
export async function importOldFormat(page: Page, file: UploadFile, project: { code: string; name: string }): Promise<string> {
  const analysed = await apiWrite(page, '/imports/analyse', { file });
  expect(analysed.ok(), await analysed.text()).toBe(true);
  const analysis = (await analysed.json()) as Analysis;
  expect(analysis.outcome, analysis.message).not.toBe('REFUSED');
  const input: Record<string, unknown> = { logType: 'MS', projectCode: project.code, projectName: project.name };
  const sheet = analysis.sheets?.[0];
  if (analysis.outcome !== 'READY' && sheet !== undefined) {
    // The columns are recognised but the log type is not certain: the proposal is confirmed as it is.
    const columns = Object.fromEntries(Object.entries(sheet.proposed).filter(([, header]) => header !== ''));
    input['mapping'] = { sheet: sheet.name, headerRow: sheet.headerRow, columns };
  }
  const committed = await apiWrite(page, `/imports/${analysis.uploadId}/commit`, { data: input });
  expect(committed.ok(), await committed.text()).toBe(true);
  await page.goto('/');
  const projectId = await projectIdOf(page, project.code);
  await expect
    .poll(async () => ((await (await page.request.get(`/api/projects/${projectId}`)).json()) as { sourceFiles: { legacy: { status: string }[] } }).sourceFiles.legacy.map((f) => f.status), { timeout: 60_000 })
    .toEqual(['ACTIVE']);
  return projectId;
}

/** Presses Tab until the element has the focus (a keyboard-only user's way to reach it). */
export async function tabTo(page: Page, target: Locator, max = 80): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement, undefined, { timeout: 2_000 }).catch(() => false)) return;
  }
  throw new Error(`Not reached with ${max} presses of Tab: ${target.toString()}`);
}

/** The submittal open in the drawer, from the address (`open=<id>`). */
export function openSubmittalId(page: Page): string {
  const id = new URL(page.url()).searchParams.get('open');
  if (id === null) throw new Error(`No open submittal in ${page.url()}`);
  return id;
}
