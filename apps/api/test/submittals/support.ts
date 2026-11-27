import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CreatedUserSchema } from '@innovo/contracts';
import { defaultProjectSettings, rowKeyOf, type SubmittalRowData } from '@innovo/domain';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { Logger } from 'pino';
import request, { type Response } from 'supertest';
import { AppModule, toCommonOptions } from '../../src/app.module';
import { LOGGER, configureApp } from '../../src/common';
import type { PrismaClient } from '../../src/database';
import { PROJECT_SETTINGS_READER } from '../../src/modules/submittals/application/ports';
import type { FileRecord } from '../../src/modules/submittals';
import type { Clock } from '../../src/platform/clock';
import { loadConfig, type AppConfig } from '../../src/platform/config';
import { createProject, createSourceFile } from '../db/factories';
import { seedAdmin } from '../http/test-app';

export const REPORT_DATE = '2026-10-19';

/** Real time for sessions and audit stamps, a fixed business date for the rules (report date 2026-10-19). */
const CLOCK_OF_TESTS: Clock = { now: () => new Date(), today: () => REPORT_DATE };
const PASSWORD = 'A-new-password-for-tests-1';

export interface Reply {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly bytes: Buffer;
}

/** A multipart upload: the `file` part (`copies` times, default once) and optional text fields. */
export interface Upload {
  readonly name: string;
  readonly bytes: Buffer;
  readonly type?: string;
  readonly fields?: Readonly<Record<string, string>>;
  readonly copies?: number;
}

/** One browser: session + CSRF cookies, JSON and multipart writes, binary downloads. */
export class Client {
  private readonly cookies = new Map<string, string>();

  constructor(private readonly server: ReturnType<INestApplication['getHttpServer']>) {}

  async send(
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: unknown,
    file?: Upload,
  ): Promise<Reply> {
    const req = request(this.server)[method](`/api${path}`).buffer(true).parse(binary);
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    if (cookie !== '') void req.set('Cookie', cookie);
    const csrf = this.cookies.get('innovo_csrf');
    if (method !== 'get' && csrf !== undefined) void req.set('x-csrf-token', csrf);
    if (file !== undefined) {
      for (let i = 0; i < (file.copies ?? 1); i++) void req.attach('file', file.bytes, { filename: file.name, contentType: file.type ?? '' });
      for (const [name, value] of Object.entries(file.fields ?? {})) void req.field(name, value);
    }
    else if (body !== undefined) void req.send(body as object);
    const res = await req;
    this.capture(res.headers['set-cookie']);
    const bytes = Buffer.isBuffer(res.body) ? res.body : Buffer.alloc(0);
    const text = bytes.toString('utf8');
    const json = (res.headers['content-type'] ?? '').includes('json') && text !== '' ? (JSON.parse(text) as unknown) : null;
    return { status: res.status, body: json, headers: res.headers, bytes };
  }

  get = (path: string) => this.send('get', path);
  post = (path: string, body: unknown = {}) => this.send('post', path, body);
  del = (path: string) => this.send('delete', path);
  upload = (path: string, file: Upload) => this.send('post', path, undefined, file);

  async login(email: string, password: string): Promise<Reply> {
    return this.post('/auth/login', { email, password });
  }

  private capture(header: unknown): void {
    if (!Array.isArray(header)) return;
    for (const line of header as string[]) {
      const [pair = ''] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index).trim();
      const value = decodeURIComponent(pair.slice(index + 1).trim());
      if (value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

/** Collects the raw body so JSON, xlsx and attachment bytes all arrive as a Buffer. */
function binary(res: Response, done: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
}

export interface Harness {
  readonly app: INestApplication;
  readonly prisma: PrismaClient;
  readonly storagePath: string;
  readonly admin: Client;
  readonly projectId: string;
  readonly fileId: string;
  /** Signs in a new user of the given role who belongs to the project. */
  user(role: 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER' | 'ADMIN'): Promise<{ client: Client; id: string }>;
  close(): Promise<void>;
}

/** Settings of the test project: the unified defaults plus two categories and one material item. */
const settingsOf = (reviewDays: { rev0: number; resubmission: number }) => ({
  ...defaultProjectSettings(reviewDays.rev0, reviewDays.resubmission),
  categories: [
    { name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'STR' },
    { name: '2.01 Joinery', group: '2. Architecture', groupCode: 'A', defaultDiscipline: 'ARC' },
  ],
  materialItems: [{ name: 'Ready mix concrete', category: '1.04 Concrete Works' }],
});

type Server = ReturnType<INestApplication['getHttpServer']>;
type Configure = (builder: TestingModuleBuilder) => TestingModuleBuilder;

/** The test project's settings come from its row (review days) plus the defaults: independent of `projects` internals. */
function settingsReader(prisma: PrismaClient) {
  type Row = { id: string; code: string; name: string; reviewDaysRev0: number; reviewDaysResubmission: number };
  const contextOf = (p: Row) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    settings: settingsOf({ rev0: p.reviewDaysRev0, resubmission: p.reviewDaysResubmission }),
  });
  return {
    get: async (id: string) => {
      const p = await prisma.project.findUnique({ where: { id } });
      return p === null ? null : contextOf(p);
    },
    // P1: the portfolio register and export read many projects at once (ProjectSettingsReader.getMany).
    getMany: async (ids: readonly string[]) =>
      (await prisma.project.findMany({ where: { id: { in: [...ids] } }, orderBy: { code: 'asc' } })).map(contextOf),
  };
}

async function bootApp(prisma: PrismaClient, config: AppConfig, configure: Configure | undefined) {
  const builder = Test.createTestingModule({
    imports: [AppModule.forRoot(config, 'api', { jobsDriver: 'in-memory', clock: CLOCK_OF_TESTS })],
  })
    .overrideProvider(PROJECT_SETTINGS_READER)
    .useValue(settingsReader(prisma));
  const moduleRef = await (configure?.(builder) ?? builder).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app, toCommonOptions(config), app.get<Logger>(LOGGER), '0.0.0-test');
  await app.init();
  return app;
}

/** The first admin, signed in with a permanent password. */
async function signInAdmin(server: Server, prisma: PrismaClient): Promise<Client> {
  const temporary = await seedAdmin(prisma);
  const admin = new Client(server);
  const login = await admin.login('admin@innovogroup.com', temporary);
  const changed = await admin.post('/auth/change-password', { currentPassword: temporary, newPassword: PASSWORD });
  if (login.status !== 200 || changed.status >= 300) throw new TypeError(`admin setup failed: ${login.status} / ${changed.status}`);
  return admin;
}

async function newUser(server: Server, admin: Client, projectId: string, role: string) {
  const email = `${role.toLowerCase()}${Math.random().toString(36).slice(2, 8)}@innovogroup.com`;
  const reply = await admin.post('/users', { email, name: `User ${role}`, role, projectIds: [projectId] });
  if (reply.status !== 201) throw new TypeError(`create user failed: ${reply.status} ${JSON.stringify(reply.body)}`);
  const created = CreatedUserSchema.parse(reply.body);
  const client = new Client(server);
  await client.login(email, created.temporaryPassword);
  await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: PASSWORD });
  return { client, id: created.user.id };
}

export async function startHarness(
  databaseUrl: string,
  prisma: PrismaClient,
  options: { allowLogEdits?: boolean; configure?: Configure } = {},
): Promise<Harness> {
  const storagePath = mkdtempSync(join(tmpdir(), 'innovo-attachments-'));
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
    // A whole test file signs in from one address; the limit itself is tested in common/http (D58).
    LOGIN_RATE_LIMIT_PER_IP: '10000',
    LOG_LEVEL: 'silent',
    API_DOCS_ENABLED: 'false',
    STORAGE_LOCAL_PATH: storagePath,
    ALLOW_LOG_EDITS: String(options.allowLogEdits ?? true),
  });
  const app = await bootApp(prisma, config, options.configure);
  const server = app.getHttpServer() as Server;
  const admin = await signInAdmin(server, prisma);
  const project = await createProject(prisma, { status: 'ACTIVE' });
  const file = await createSourceFile(prisma, project.id, 'SD');
  return {
    app,
    prisma,
    storagePath,
    admin,
    projectId: project.id,
    fileId: file.id,
    user: (role) => newUser(server, admin, project.id, role),
    close: async () => {
      await app.close();
      rmSync(storagePath, { recursive: true, force: true });
    },
  };
}

const BLANK: SubmittalRowData = {
  logType: 'SD', submittalRef: 'SD-001', rev: 0, folderLink: null, category: null, materialItem: null,
  sourceDiscipline: null, title: null, subcontractor: null, subconTransmittalNo: null, workflowRef: null,
  plannedSubmissionDate: null, dateSubmitted: null, dateReturned: null, consultantCode: null, overdueDays: 0,
  overdueSource: 'EXCEL', remarks: null, location1: null, location2: null, location3: null, drawingNo: null,
  drawingTitle: null, sheetCount: null, clearCopy: null, bbs: null, materialDescription: null, manufacturer: null,
  dateReceivedFromSubcon: null, consultantResponseRef: null, sampleRequired: null, sampleRef: null,
  sustainabilityReview: null, transmittalToSubcon: null, dateSentToSubcon: null, customFields: {},
  source: 'UNIFIED', sourceFileId: null, sourceRow: 5, drawings: [], retired: false,
};

/** A file record (importer output) with its upsert key; override what a test needs. */
export function record(overrides: Partial<SubmittalRowData>, sheet = 'SD Log'): FileRecord {
  const data = { ...BLANK, ...overrides };
  return { rowKey: rowKeyOf(data), data, warnings: [], sheet };
}
