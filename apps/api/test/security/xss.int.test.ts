import { UNIFIED_MS_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Hit } from './attack-client';
import { leaksInternals } from './probes';
import { importLog, publishLesson, startWorld, type World } from './world';
import { columnOf, exportSheets } from '../support/export-sheets';
import { readZip } from './zip';

/**
 * OWASP A03 Injection, stored XSS and spreadsheet-formula injection (penetration test, D63). The API is a JSON API: a payload is
 * data. It must come back byte for byte as a JSON string (the React UI renders text; its browser check was removed with the demo build, ADR-0028, risk R-SEC3),
 * under `application/json` + `nosniff` + a `default-src 'none'` CSP, never as HTML; downloads are attachments; an Excel
 * export never turns text into a formula, and prefixes formula-looking text with an apostrophe (owner decision 21 Dec 2026).
 */
export const XSS: readonly string[] = [
  '<script>window.__pwned=1</script>',
  '<img src=x onerror="window.__pwned=1">',
  '"><svg/onload=window.__pwned=1>',
  "javascript:window.__pwned=1//",
  '</textarea><iframe srcdoc="<script>parent.__pwned=1</script>">',
  "{{constructor.constructor('window.__pwned=1')()}}",
];
const FORMULAS: readonly string[] = ['=HYPERLINK("https://evil.example","x")', '+cmd|\' /C calc\'!A0', '@SUM(1+1)*cmd|\' /C calc\'!A0', '-2+3'];

function assertJsonData(hit: Hit): void {
  expect(hit.status).toBeLessThan(300);
  expect(String(hit.headers['content-type'])).toMatch(/^application\/json/);
  expect(hit.headers['x-content-type-options']).toBe('nosniff');
  expect(String(hit.headers['content-security-policy'])).toContain("default-src 'none'");
  expect(leaksInternals(hit)).toBeNull();
}

describe('stored XSS and formula injection are kept as data (A03)', () => {
  let world: World;

  beforeAll(async () => {
    world = await startWorld();
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('issues: every free-text field returns the payload unchanged as a JSON string', async () => {
    for (const payload of XSS) {
      const created = await world.as.engineer.post('/issues', {
        type: 'IMPACT', title: payload, actionBy: payload, suggestion: payload, letterReference: payload, risk: payload, originator: payload,
      });
      assertJsonData(created);
      const id = (created.json as { id: string }).id;
      const listed = await world.as.viewer.get(`/issues?q=${encodeURIComponent(payload.slice(0, 20))}&pageSize=200`);
      assertJsonData(listed);
      const item = (listed.json as { items: { id: string; title: string; suggestion: string }[] }).items.find((i) => i.id === id);
      expect(item?.title).toBe(payload);
      expect(item?.suggestion).toBe(payload);
    }
  });

  it('lessons, comments, project names and user names return the payload unchanged', async () => {
    const { admin, engineer, viewer } = world.as;
    const base = `/projects/${world.ids.p1}/submittals/${world.ids.p1Submittal}`;
    for (const payload of XSS) {
      const lesson = await publishLesson(admin, { title: payload, date: '2026-10-01', description: payload, recommendation: payload });
      const read = await viewer.get(`/lessons/${lesson}`);
      assertJsonData(read);
      expect((read.json as { title: string; description: string }).description).toBe(payload);
      assertJsonData(await engineer.post(`${base}/comments`, { body: payload }));
      const comments = (await viewer.get(`${base}/comments`)).json as { items: { body: string }[] };
      expect(comments.items.map((c) => c.body)).toContain(payload);
    }
    const renamed = await admin.patch(`/projects/${world.ids.p1}`, { name: XSS[1] });
    assertJsonData(renamed);
    const project = (await viewer.get(`/projects/${world.ids.p1}`)).json as { name: string };
    expect(project.name).toBe(XSS[1]);
    const user = await admin.patch(`/users/${world.ids.targetUser}`, { name: XSS[0] });
    assertJsonData(user);
    await admin.patch(`/projects/${world.ids.p1}`, { name: 'Our Tower' });
  });

  it('a crafted workbook: cell text with script and formulas is imported as text, never evaluated', async () => {
    // The MS template has no Title column: the free text goes into Material Description, Subcontractor and Remarks. The
    // first six sample rows are six different Ref. Nos. at Rev 0, so every one is a latest (L) row in the register. All 12
    // rows of the world's log stay, so the sync applies at once (fewer rows would be held: SYNC_HOLD_MANY_REMOVED_PERCENT).
    const rows = msSampleRows().slice(0, 12).map((row, i) => i >= XSS.length ? row : ({
      fields: { ...row.fields, materialDescription: XSS[i] ?? '', subcontractor: FORMULAS[i % FORMULAS.length] ?? '', remarks: XSS[(i + 1) % XSS.length] ?? '' },
    }));
    const bytes = buildUnifiedWorkbook({
      profile: UNIFIED_MS_V1, rows,
      header: { name: XSS[2] ?? '', code: world.ids.p1Code, client: XSS[0] ?? '', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 },
    });
    const uploaded = await importLog(world.as.admin, '<svg onload=alert(1)>.xlsx', bytes);
    expect(uploaded.status, uploaded.text).toBe(202);
    const register = await world.as.viewer.get(`/projects/${world.ids.p1}/submittals?logType=MS&pageSize=200`);
    assertJsonData(register);
    type Item = { materialDescription: string | null; subcontractor: string | null; remarks: string | null };
    const items = (register.json as { items: Item[] }).items;
    for (const payload of XSS) {
      expect(items.some((i) => i.materialDescription === payload), payload).toBe(true);
      expect(items.some((i) => i.remarks === payload), payload).toBe(true);
    }
    for (const formula of FORMULAS) expect(items.some((i) => i.subcontractor === formula), formula).toBe(true);
    const files = await world.as.viewer.get(`/projects/${world.ids.p1}/source-files`);
    assertJsonData(files);
  });

  it('the Excel export writes formula-looking text as a text cell with a leading apostrophe, never as a formula', async () => {
    const exported = await world.as.viewer.get(`/projects/${world.ids.p1}/exports/submittals?logType=MS`);
    expect(exported.status).toBe(200);
    expect(String(exported.headers['content-disposition'])).toMatch(/^attachment;/);
    const parts = readZip(exported.bytes);
    const sheets = [...parts].filter(([name]) => name.startsWith('xl/worksheets/')).map(([, data]) => data.toString('utf8'));
    expect(sheets.join('\n')).not.toMatch(/<f[ >]/);
    // Every string is a string cell (never a formula). In the register export a text that starts with = + - @ (or tab,
    // CR) also gets a leading apostrophe as part of its value, so it stays text even when a copy is saved as CSV.
    const subcontractors = (await exportSheets(exported.bytes)).flatMap((sheet) => columnOf(sheet, 'Subcontractor'));
    for (const formula of FORMULAS) {
      const cell = subcontractors.find((value) => value === `'${formula}`);
      expect(typeof cell, formula).toBe('string');
      expect(subcontractors, formula).not.toContain(formula);
    }
  });

  const HTML_PAGE = Buffer.from('<html><body><script>window.__pwned=1</script></body></html>');
  const HTML_NAME = '"><img src=x onerror=alert(1)>.txt';
  const attachmentsOf = (w: World): string => `/projects/${w.ids.p1}/submittals/${w.ids.p1Submittal}/attachments`;

  it('refuses an attachment the client declares as text/html, and stores nothing', async () => {
    const base = attachmentsOf(world);
    const before = ((await world.as.viewer.get(base)).json as { items: unknown[] }).items.length;
    const refused = await world.as.engineer.upload(base, [{ name: HTML_NAME, bytes: HTML_PAGE, type: 'text/html' }]);
    expect(refused.status, refused.text).toBe(400);
    expect(refused.json).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(String(refused.headers['content-type'])).not.toMatch(/html/);
    expect(leaksInternals(refused)).toBeNull();
    const after = ((await world.as.viewer.get(base)).json as { items: unknown[] }).items.length;
    expect(after).toBe(before);
  });

  it('downloads an attachment with HTML inside as text/plain attachment, never inline HTML', async () => {
    const base = attachmentsOf(world);
    // The same bytes under an allowed declaration: they are stored, so the download is what must keep them harmless.
    const stored = await world.as.engineer.upload(base, [{ name: HTML_NAME, bytes: HTML_PAGE, type: 'text/plain' }]);
    expect(stored.status, stored.text).toBe(201);
    const attachment = stored.json as { id: string; fileName: string };
    expect(attachment.fileName).toMatch(/^[A-Za-z0-9._-]+$/);
    const download = await world.as.viewer.get(`${base}/${attachment.id}`);
    expect(download.headers['content-type']).toMatch(/^text\/plain/);
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(String(download.headers['content-disposition'])).toMatch(/^attachment; filename="[A-Za-z0-9._-]+"/);
    expect(String(download.headers['content-security-policy'])).toContain("default-src 'none'");
    expect(download.bytes.equals(HTML_PAGE)).toBe(true);
  });
});
