import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  CreatedUserSchema,
  MAX_PROJECT_IMAGE_BYTES,
  ProjectAdminListSchema,
  ProjectImageSchema,
  ProjectListSchema,
  ProjectSchema,
} from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { startHarness, type Harness } from '../submittals/support';
import { waitFor, waitingOn } from '../dbtests/locks';
import { withClient } from '../support/pg-client';

const PASSWORD = 'A-new-password-for-tests-1';
type Server = ReturnType<INestApplication['getHttpServer']>;

interface Reply {
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly headers: Record<string, string>;
  readonly bytes: Buffer;
}

const binary = (res: Response, done: (error: Error | null, body: Buffer) => void): void => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

/** A signed-in browser for the photo routes: PUT multipart, PATCH JSON, binary GET with request headers. */
class PhotoClient {
  private constructor(
    private readonly server: Server,
    private readonly cookie: string,
    private readonly csrf: string,
  ) {}

  static async signIn(server: Server, email: string, password: string): Promise<PhotoClient> {
    const login = await request(server).post('/api/auth/login').send({ email, password });
    const pairs = ((login.headers['set-cookie'] as unknown as string[] | undefined) ?? []).map((l) => l.split(';')[0] ?? '');
    const csrf = decodeURIComponent(pairs.find((p) => p.startsWith('innovo_csrf='))?.split('=')[1] ?? '');
    return new PhotoClient(server, pairs.join('; '), csrf);
  }

  async send(
    method: 'get' | 'put' | 'patch' | 'delete' | 'post',
    path: string,
    options: { json?: object; file?: { bytes: Buffer; name: string; type: string }; headers?: Record<string, string> } = {},
  ): Promise<Reply> {
    const req = request(this.server)[method](`/api${path}`).set('Cookie', this.cookie).buffer(true).parse(binary);
    if (method !== 'get') void req.set('x-csrf-token', this.csrf);
    for (const [name, value] of Object.entries(options.headers ?? {})) void req.set(name, value);
    if (options.file !== undefined) void req.attach('file', options.file.bytes, { filename: options.file.name, contentType: options.file.type });
    else if (options.json !== undefined) void req.send(options.json);
    const res = await req;
    const bytes = Buffer.isBuffer(res.body) ? res.body : Buffer.alloc(0);
    const isJson = String(res.headers['content-type'] ?? '').includes('json') && bytes.length > 0;
    const body = isJson ? (JSON.parse(bytes.toString('utf8')) as Record<string, unknown>) : {};
    return { status: res.status, body, headers: res.headers as Record<string, string>, bytes };
  }

  upload = (path: string, bytes: Buffer, name = 'site.jpg', type = 'image/jpeg') =>
    this.send('put', path, { file: { bytes, name, type } });
}

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 90, b: 160 } } });

describe('project photo (HTTP, PostgreSQL, local storage)', () => {
  let db: TestDatabase;
  let h: Harness;
  let server: Server;
  let admin: PhotoClient;
  let member: PhotoClient;
  let outsider: PhotoClient;
  let jpeg: Buffer;
  let png: Buffer;
  const path = () => `/projects/${h.projectId}/image`;
  const storedFiles = (): string[] => {
    const dir = join(h.storagePath, 'projects', h.projectId, 'image');
    return existsSync(dir) ? readdirSync(dir).sort() : [];
  };

  /** A user of `role` signed in with a permanent password, member of `projectIds`. */
  async function user(role: string, projectIds: string[]): Promise<PhotoClient> {
    const email = `${role.toLowerCase()}${Math.random().toString(36).slice(2, 8)}@innovogroup.com`;
    const created = CreatedUserSchema.parse((await admin.send('post', '/users', { json: { email, name: role, role, projectIds } })).body);
    const client = await PhotoClient.signIn(server, email, created.temporaryPassword);
    await client.send('post', '/auth/change-password', { json: { currentPassword: created.temporaryPassword, newPassword: PASSWORD } });
    return PhotoClient.signIn(server, email, PASSWORD);
  }

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    server = h.app.getHttpServer() as Server;
    admin = await PhotoClient.signIn(server, 'admin@innovogroup.com', PASSWORD);
    member = await user('ENGINEER', [h.projectId]);
    const other = await createProject(db.prisma, { status: 'ACTIVE' });
    outsider = await user('ENGINEER', [other.id]);
    jpeg = await solid(2400, 1200).withExif({ IFD0: { Copyright: 'secret-owner' } }).jpeg().toBuffer();
    png = await solid(120, 80).png().toBuffer();
  });
  afterAll(async () => {
    await h?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.prisma.projectImage.deleteMany({});
    rmSync(join(h.storagePath, 'projects'), { recursive: true, force: true });
  });

  it('uploads, serves renditions with ETag / cache headers, and shows the image on every project shape', async () => {
    const reply = await admin.upload(path(), jpeg);
    expect(reply.status).toBe(200);
    const image = ProjectImageSchema.parse(reply.body);
    expect(image).toMatchObject({ width: 1920, height: 960, focalX: 0.5, focalY: 0.35 });
    expect(storedFiles()).toHaveLength(2);

    const banner = await member.send('get', image.url.replace(/^\/api/, ''));
    expect(banner.status).toBe(200);
    expect(banner.headers['content-type']).toBe('image/webp');
    expect(banner.headers['x-content-type-options']).toBe('nosniff');
    expect(banner.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect((await sharp(banner.bytes).metadata()).exif).toBeUndefined();
    expect(banner.bytes.toString('latin1')).not.toContain('secret-owner');
    const thumb = await member.send('get', image.thumbUrl.replace(/^\/api/, ''));
    expect(await sharp(thumb.bytes).metadata()).toMatchObject({ format: 'webp', width: 320, height: 160 });

    const unversioned = await member.send('get', path());
    expect(unversioned.headers['cache-control']).toBe('private, no-cache');
    const again = await member.send('get', path(), { headers: { 'If-None-Match': banner.headers['etag'] ?? '' } });
    expect(again.status).toBe(304);

    expect(ProjectSchema.parse((await member.send('get', `/projects/${h.projectId}`)).body).image).toEqual(image);
    const listed = ProjectListSchema.parse((await member.send('get', '/projects')).body).items;
    expect(listed.find((p) => p.id === h.projectId)?.image).toEqual(image);
    const adminRows = ProjectAdminListSchema.parse((await admin.send('get', '/admin/projects')).body).items;
    expect(adminRows.find((p) => p.id === h.projectId)?.image).toEqual(image);
    const audit = await db.prisma.auditLog.findMany({ where: { projectId: h.projectId, action: 'project.image.set' } });
    expect(audit).toHaveLength(1);
  });

  it('replaces (old bytes gone, new version), moves the focal point, removes', async () => {
    const first = ProjectImageSchema.parse((await admin.upload(path(), jpeg)).body);
    const before = storedFiles();
    const second = ProjectImageSchema.parse((await admin.upload(path(), png, 'plan.png', 'image/png')).body);
    expect(second.url).not.toBe(first.url);
    expect(second).toMatchObject({ width: 120, height: 80 });
    expect(storedFiles()).toHaveLength(2);
    expect(storedFiles().some((f) => before.includes(f))).toBe(false);
    expect((await member.send('get', first.url.replace(/^\/api/, ''))).headers['cache-control']).toBe('private, no-cache');

    const moved = await admin.send('patch', path(), { json: { focalX: 0.25, focalY: 0.75 } });
    expect(ProjectImageSchema.parse(moved.body)).toMatchObject({ focalX: 0.25, focalY: 0.75, url: second.url });
    expect((await admin.send('patch', path(), { json: { focalX: 2, focalY: 0 } })).body).toMatchObject({ code: 'VALIDATION_FAILED' });

    expect((await admin.send('delete', path())).status).toBe(204);
    expect(storedFiles()).toEqual([]);
    expect((await member.send('get', path())).status).toBe(404);
    expect((await admin.send('delete', path())).status).toBe(404);
    const actions = (await db.prisma.auditLog.findMany({ where: { projectId: h.projectId, action: { startsWith: 'project.image' } } })).map((a) => a.action);
    expect(actions.filter((a) => a === 'project.image.removed')).toHaveLength(1);
  });

  it('refuses a renamed .exe, an SVG, an oversize file, a missing file and undecodable bytes', async () => {
    const exe = Buffer.concat([Buffer.from('MZ\u0090\u0000'), Buffer.alloc(200)]);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const cases: [Reply, number, string, string][] = [
      [await admin.upload(path(), exe, 'site.png', 'image/png'), 415, 'UNSUPPORTED_MEDIA_TYPE', 'PROJECT_IMAGE_TYPE_NOT_ALLOWED'],
      [await admin.upload(path(), svg, 'logo.svg', 'image/svg+xml'), 415, 'UNSUPPORTED_MEDIA_TYPE', 'PROJECT_IMAGE_TYPE_NOT_ALLOWED'],
      [await admin.upload(path(), Buffer.concat([png, Buffer.alloc(MAX_PROJECT_IMAGE_BYTES)])), 413, 'PAYLOAD_TOO_LARGE', 'PROJECT_IMAGE_TOO_LARGE'],
      [await admin.upload(path(), Buffer.alloc(MAX_PROJECT_IMAGE_BYTES * 2)), 413, 'PAYLOAD_TOO_LARGE', 'PROJECT_IMAGE_TOO_LARGE'],
      [await admin.send('put', path(), { json: {} }), 400, 'VALIDATION_FAILED', 'PROJECT_IMAGE_FILE_MISSING'],
      [await admin.upload(path(), png.subarray(0, 60), 'cut.png', 'image/png'), 422, 'IMAGE_INVALID', 'PROJECT_IMAGE_UNREADABLE'],
    ];
    for (const [reply, status, code, rule] of cases) {
      expect(reply.status).toBe(status);
      expect(reply.body).toMatchObject({ code, errors: [{ path: 'file', code: rule }] });
    }
    expect(storedFiles()).toEqual([]);
    expect(await db.prisma.projectImage.count()).toBe(0);
  });

  it('lets only admins write, and only users who can see the project read', async () => {
    expect((await member.upload(path(), jpeg)).status).toBe(403);
    expect((await member.send('patch', path(), { json: { focalX: 0.1, focalY: 0.1 } })).status).toBe(403);
    expect((await member.send('delete', path())).status).toBe(403);
    expect(storedFiles()).toEqual([]);
    await admin.upload(path(), png, 'plan.png', 'image/png');
    expect((await outsider.send('get', path())).status).toBe(404);
    const signedOut = await request(server).get(`/api${path()}`);
    expect(signedOut.status).toBe(401);
  });

  it('a remove waits for the project row lock that a replace holds, so it never deletes a newer photo', async () => {
    expect((await admin.upload(path(), png, 'plan.png', 'image/png')).status).toBe(200);
    let release = (): void => undefined;
    let lockTaken = (): void => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const taken = new Promise<void>((resolve) => (lockTaken = resolve));
    const lock = db.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM projects WHERE id = ${h.projectId}::uuid FOR UPDATE`;
        lockTaken();
        await held;
      },
      { timeout: 20_000 },
    );
    await taken;
    let finished = false;
    const removal = admin.send('delete', path()).then((reply) => ((finished = true), reply));
    // Proof that the removal waits on the row lock, read from the database rather than guessed from a delay.
    await withClient(db.ownerUrl, (observer) =>
      waitFor(async () => (await waitingOn(observer, 'transactionid')) + (await waitingOn(observer, 'tuple')) > 0, 'the removal to wait on the row lock'));
    expect(finished).toBe(false);
    expect(await db.prisma.projectImage.count({ where: { projectId: h.projectId } })).toBe(1);
    release();
    await lock;
    expect((await removal).status).toBe(204);
    expect(storedFiles()).toEqual([]);
  });

  it('deleting the project removes the photo row and its bytes', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const photoPath = `/projects/${project.id}/image`;
    expect((await admin.upload(photoPath, png, 'plan.png', 'image/png')).status).toBe(200);
    const dir = join(h.storagePath, 'projects', project.id, 'image');
    const files = (): string[] => (existsSync(dir) ? readdirSync(dir) : []);
    expect(files()).toHaveLength(2);
    expect((await admin.send('delete', `/projects/${project.id}`)).status).toBe(204);
    expect(files()).toEqual([]);
    expect(await db.prisma.projectImage.count({ where: { projectId: project.id } })).toBe(0);
  });
});
