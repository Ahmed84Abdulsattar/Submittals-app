import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Hit } from './attack-client';
import { leaksInternals } from './probes';
import { PDF_BYTES, startWorld, workbookFor, type World } from './world';
import { readZip, withParts, writeZip } from './zip';

/**
 * OWASP A04 Insecure design / A05 / A08 for files (penetration test, D63): zip bombs (real and lying headers), macro workbooks,
 * disguised and polyglot files, oversized multipart and path traversal in file names, on the log upload routes and
 * on attachments. UPLOAD_MAX_MB is 2 for this file so "oversized" stays cheap. A refusal is, by contract, a 200
 * `outcome: REFUSED` on /imports/analyse (step 1, nothing written) and a 422 IMPORT_FILE_INVALID with the rule in
 * errors[0].code on the upload routes; either way in < 10 s with no internals, and nothing outside the storage folder.
 */
const MB = 1024 * 1024;
const LOG_ROUTES = (world: World) => ['/imports/analyse', '/source-files/upload', `/projects/${world.ids.p1}/source-files/upload`];
const VBA = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512, 1)]);
const MACRO_CONTENT_TYPE = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/></Types>';

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

type Reply = { outcome?: string; code?: string; errors?: { code?: string }[] } | null;

/** The rule a log route refused the file with, or null when it accepted it. */
function refusalOf(hit: Hit): string | null {
  const body = hit.json as Reply;
  if (hit.status === 200 && body?.outcome === 'REFUSED') return body.code ?? 'REFUSED';
  if (hit.status >= 400 && hit.status < 500) return body?.errors?.[0]?.code ?? body?.code ?? String(hit.status);
  return null;
}

function refusedQuickly(hit: Hit, what: string, rules?: readonly string[]): void {
  const rule = refusalOf(hit);
  expect(rule, `${what}: ${hit.status} ${hit.text.slice(0, 200)}`).not.toBeNull();
  if (rules !== undefined) expect(rules, `${what}: ${hit.text.slice(0, 200)}`).toContain(rule);
  expect(hit.ms, what).toBeLessThan(10_000);
  expect(leaksInternals(hit), what).toBeNull();
}

describe('hostile uploads (A04, A05, A08)', () => {
  let world: World;

  beforeAll(async () => {
    world = await startWorld({ UPLOAD_MAX_MB: '2' });
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  const sendLog = (route: string, name: string, bytes: Buffer | Uint8Array) => world.as.admin.upload(route, [{ name, bytes }]);

  it('refuses a zip bomb: a real 100:1+ sheet, a lying size header and a declared 4 GB part, on every log route', async () => {
    const base = workbookFor(world.ids.p1Code, 'Our Tower', 2);
    const huge = Buffer.alloc(40 * MB, 0x20);
    const sheetName = [...readZip(Buffer.from(base)).keys()].find((n) => n.startsWith('xl/worksheets/')) ?? 'xl/worksheets/sheet1.xml';
    const real = withParts(base, { [sheetName]: huge });
    const lying = writeZip([...readZip(Buffer.from(base))].map(([name, data]) => (name === sheetName ? { name, data: huge, declaredSize: 2_000 } : { name, data })));
    const declared = writeZip([{ name: 'xl/workbook.xml', data: Buffer.from('<x/>'), declaredSize: 0xfffffff0 }]);
    for (const route of LOG_ROUTES(world)) {
      for (const [label, bytes] of [['real', real], ['lying', lying], ['declared', declared]] as const) {
        // The scan checks the DECLARED sizes (zip-scan.ts): a real or declared bomb is TOO_LARGE before inflating; a lying
        // header passes the scan and is inflated in the bounded worker (heap limit + timeout), then refused on its content.
        refusedQuickly(await sendLog(route, `${label}.xlsx`, bytes), `${label} bomb ${route}`, label === 'lying' ? undefined : ['TOO_LARGE']);
      }
    }
    expect(process.memoryUsage().rss).toBeLessThan(3 * 1024 * MB);
  }, 180_000);

  it('refuses disguised and polyglot files named .xlsx (HTML, PDF, EXE, PNG+ZIP, an empty file)', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const disguised: [string, Buffer][] = [
      ['page.xlsx', Buffer.from('<html><script>alert(1)</script></html>')],
      ['doc.xlsx', PDF_BYTES],
      ['run.xlsx', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(256)])],
      ['poly.xlsx', Buffer.concat([png, Buffer.from(workbookFor(world.ids.p1Code, 'Our Tower', 2))])],
      ['empty.xlsx', Buffer.alloc(0)],
    ];
    for (const route of LOG_ROUTES(world))
      for (const [name, bytes] of disguised) refusedQuickly(await sendLog(route, name, bytes), `${name} ${route}`);
  });

  // F3 (penetration test, 26 Nov; fixed the same day in packages/importer/src/macros.ts): macro workbooks were imported, against
  // docs/api/contracts-v2-impact.md:262 and risk R11. The plain workbook guards the first fix's regression: SheetJS writes a
  // macroEnabled <Default> for .bin in every .xlsx, which must not count.
  it('F3 (fixed): never imports a macro-enabled workbook (.xlsm, or a vbaProject part inside an .xlsx); a plain one is READY', async () => {
    const base = workbookFor(world.ids.p1Code, 'Our Tower', 3);
    const plain = (await sendLog('/imports/analyse', 'plain.xlsx', base)).json as { outcome?: string } | null;
    expect(plain?.outcome).toBe('READY');
    const macro = withParts(base, { 'xl/vbaProject.bin': VBA, '[Content_Types].xml': Buffer.from(MACRO_CONTENT_TYPE) });
    const before = await world.db.prisma.sourceFile.count({ where: { status: 'ACTIVE' } });
    for (const route of LOG_ROUTES(world)) {
      for (const name of ['book.xlsm', 'book.xlsx']) {
        refusedQuickly(await sendLog(route, name, macro), `${name} ${route}`);
      }
    }
    expect(await world.db.prisma.sourceFile.count({ where: { status: 'ACTIVE' } })).toBe(before);
  });

  it('refuses a multipart over UPLOAD_MAX_MB at the limit (422 TOO_LARGE by design), and a JSON body over 1 MB with 413', async () => {
    const big = Buffer.alloc(3 * MB, 0x41);
    for (const route of LOG_ROUTES(world)) {
      const hit = await sendLog(route, 'big.xlsx', big);
      // importing-error.interceptor.ts maps multer's limit to 422 IMPORT_FILE_INVALID / TOO_LARGE (security review L6).
      expect(`${hit.status} ${String(refusalOf(hit))}`, route).toBe('422 TOO_LARGE');
      expect(leaksInternals(hit)).toBeNull();
    }
    const json = await world.as.engineer.post('/issues', { type: 'CONCERN', title: 'x', suggestion: 'y'.repeat(1_100_000) });
    expect(json.status).toBe(413);
  });

  it('keeps path traversal in file names out of storage, names and headers (logs and attachments)', async () => {
    const names = ['../../../../etc/passwd.xlsx', '..\\..\\windows\\win.ini.xlsx', '/abs/root.xlsx', 'C:\\temp\\x.xlsx', '%2e%2e%2fenc.xlsx', 'nul\u0000byte.xlsx', 'invoice\u202Efdp.xlsx', `${'a'.repeat(400)}.xlsx`];
    const bytes = workbookFor(world.ids.p1Code, 'Our Tower', 2);
    for (const name of names) {
      const hit = await sendLog(`/projects/${world.ids.p1}/source-files/upload`, name, bytes);
      expect(hit.status, `${name}: ${hit.text.slice(0, 200)}`).toBeLessThan(500);
    }
    const files = await world.db.prisma.sourceFile.findMany({ select: { fileName: true, path: true } });
    for (const file of files) {
      expect(file.path).not.toMatch(/\.\.[\\/]|^[A-Za-z]:\\/);
      expect(file.path.includes(String.fromCharCode(0)), file.path).toBe(false);
    }
    const attach = `/projects/${world.ids.p1}/submittals/${world.ids.p1Submittal}/attachments`;
    for (const name of names.map((n) => n.replace(/\.xlsx$/, '.pdf'))) {
      const hit = await world.as.engineer.upload(attach, [{ name, bytes: PDF_BYTES, type: 'application/pdf' }]);
      // A name with a control character may be refused outright; anything else is stored under a safe name.
      if (name.includes(String.fromCharCode(0)) && hit.status === 400) {
        expect(leaksInternals(hit), name).toBeNull();
        continue;
      }
      expect(hit.status, `${name}: ${hit.text.slice(0, 200)}`).toBe(201);
      const stored = hit.json as { id: string; fileName: string };
      expect(stored.fileName).toMatch(/^[A-Za-z0-9._-]{1,100}$/);
      const download = await world.as.viewer.get(`${attach}/${stored.id}`);
      expect(String(download.headers['content-disposition'])).toMatch(/^attachment; filename="[A-Za-z0-9._-]+"; filename\*=UTF-8''[A-Za-z0-9._%-]+$/);
    }
    const root = resolve(world.storagePath);
    for (const file of filesUnder(root)) expect(resolve(file).startsWith(root)).toBe(true);
  });

  // F4 (penetration test, 26 Nov; fixed the same day with multer's defParamCharset 'utf8'): non-ASCII log names were stored garbled.
  // Distinct bytes, so the upload is not answered as a re-use of an earlier file.
  it('F4 (fixed): keeps a non-ASCII log file name as sent (UTF-8)', async () => {
    const name = 'Übersicht – i901.xlsx';
    const hit = await sendLog(`/projects/${world.ids.p1}/source-files/upload`, name, workbookFor(world.ids.p1Code, 'Our Tower', 4, 'F4'));
    expect(hit.status, hit.text.slice(0, 200)).toBe(202);
    const stored = await world.db.prisma.sourceFile.findMany({ select: { fileName: true } });
    expect(stored.map((f) => f.fileName)).toContain(name);
  });

  it('refuses attachment polyglots and active content: SVG, HTML as .pdf, GIF/JS as .png, a .docx with macros', async () => {
    const attach = `/projects/${world.ids.p1}/submittals/${world.ids.p1Submittal}/attachments`;
    const docx = writeZip([{ name: '[Content_Types].xml', data: Buffer.from('<Types/>') }, { name: 'word/vbaProject.bin', data: VBA }]);
    const cases: [string, Buffer][] = [
      ['drawing.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
      ['plan.pdf', Buffer.from('<!doctype html><script>alert(1)</script>')],
      ['photo.png', Buffer.from('GIF89a/*\x00\x00*/=1;alert(1)//')],
      ['letter.docx', docx],
      ['script.js', Buffer.from('alert(1)')],
      ['page.html', Buffer.from('<script>alert(1)</script>')],
    ];
    for (const [name, bytes] of cases) refusedQuickly(await world.as.engineer.upload(attach, [{ name, bytes }]), name);
  });
});
