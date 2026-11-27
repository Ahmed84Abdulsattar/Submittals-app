import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NEW_PASSWORD, type TestApp } from '../http/test-app';

export interface UploadReply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/** A signed-in browser that can send multipart uploads (the shared TestClient only speaks JSON). */
export class UploadClient {
  private constructor(
    private readonly server: ReturnType<INestApplication['getHttpServer']>,
    private readonly cookie: string,
    private readonly csrf: string,
  ) {}

  /** Signs in an account whose password is already the permanent one. */
  static async signIn(testApp: TestApp, email: string, password = NEW_PASSWORD): Promise<UploadClient> {
    const server = testApp.app.getHttpServer() as ReturnType<INestApplication['getHttpServer']>;
    const login = await request(server).post('/api/auth/login').send({ email, password });
    const lines = (login.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const pairs = lines.map((l) => l.split(';')[0] ?? '');
    const csrf = pairs.find((p) => p.startsWith('innovo_csrf='))?.split('=')[1] ?? '';
    return new UploadClient(server, pairs.join('; '), decodeURIComponent(csrf));
  }

  /** `POST /api<path>` with the workbook as the `file` field and any extra form fields. */
  async upload(path: string, bytes: Uint8Array, fields: Record<string, string> = {}, fileName = 'log.xlsx'): Promise<UploadReply> {
    const req = request(this.server).post(`/api${path}`).set('Cookie', this.cookie).set('x-csrf-token', this.csrf);
    for (const [name, value] of Object.entries(fields)) void req.field(name, value);
    const res = await req.attach('file', Buffer.from(bytes), fileName);
    return { status: res.status, body: res.body as Record<string, unknown> };
  }

  async send(method: 'get' | 'post' | 'delete', path: string, body: object = {}): Promise<UploadReply> {
    const req = request(this.server)[method](`/api${path}`).set('Cookie', this.cookie).set('x-csrf-token', this.csrf);
    const res = await (method === 'post' ? req.send(body) : req);
    return { status: res.status, body: res.body as Record<string, unknown> };
  }
}
