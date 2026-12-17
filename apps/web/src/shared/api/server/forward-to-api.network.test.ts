// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forwardToApi } from './forward-to-api';

/** Over a real connection: what a faked fetch cannot show (a 401 to a streamed body used to become a 502). */
describe('forwardToApi over the network', () => {
  let server: Server;
  let target: URL;

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (part: Buffer) => (body += part.toString()));
      request.on('end', () => {
        response.writeHead(Number(request.headers['x-answer']), { 'content-type': 'application/problem+json' });
        response.end(JSON.stringify({ cookie: request.headers.cookie, body }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    target = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const send = (method: string, answer: number) =>
    forwardToApi(
      new Request('https://web.example.test/api/auth/login', {
        method,
        headers: { cookie: 'innovo_session=s', 'x-answer': String(answer) },
        body: '{"email":"a"}',
      }),
      target,
    );

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s: a 401 reaches the browser as a 401, with its body', async (method) => {
    const response = await send(method, 401);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ cookie: 'innovo_session=s', body: '{"email":"a"}' });
  });

  it.each([200, 403, 409, 422, 500])('a %i is passed on as it is', async (status) => {
    expect((await send('POST', status)).status).toBe(status);
  });
});
