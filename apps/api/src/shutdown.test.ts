import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { shutdownGracefully } from './shutdown';

/** A server whose /slow answer takes `ms`; resolves its port once listening. */
async function slowServer(ms: number, steps: string[]): Promise<{ server: Server; port: number }> {
  const server = createServer((req, res) => {
    res.on('finish', () => steps.push(`answered ${req.url ?? ''}`));
    setTimeout(() => res.end(req.url), req.url === '/slow' ? ms : 0);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

const get = (port: number, path: string): Promise<string> =>
  new Promise((resolve, reject) => {
    httpRequest({ host: '127.0.0.1', port, path, agent: false }, (res) => {
      let body = '';
      res.on('data', (chunk: Buffer) => (body += chunk.toString()));
      res.on('end', () => resolve(body));
    })
      .on('error', reject)
      .end();
  });

describe('graceful shutdown (D58)', () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.closeAllConnections();
    server = undefined;
  });

  it('marks not ready, finishes the open request, refuses new ones, then closes the app', async () => {
    const steps: string[] = [];
    const started = await slowServer(300, steps);
    server = started.server;
    // Shut down only once the server has the request, not after a guessed delay.
    const received = new Promise((resolve) => started.server.once('request', resolve));
    const open = get(started.port, '/slow');
    await received;
    const code = await shutdownGracefully({
      markDraining: () => steps.push('draining'),
      drainDelayMs: 0,
      server,
      closeApp: () => {
        steps.push('app closed');
        return Promise.resolve();
      },
      graceMs: 5_000,
      log: () => undefined,
    });
    expect(await open).toBe('/slow');
    expect(code).toBe(0);
    expect(steps).toEqual(['draining', 'answered /slow', 'app closed']);
    await expect(get(started.port, '/late')).rejects.toThrow();
  });

  it('gives up after the grace period with exit code 1', async () => {
    const code = await shutdownGracefully({
      drainDelayMs: 0,
      closeApp: () => new Promise<void>(() => undefined),
      graceMs: 100,
      log: () => undefined,
    });
    expect(code).toBe(1);
  });

  it('returns 1 when closing the app fails', async () => {
    const logged: string[] = [];
    const code = await shutdownGracefully({
      drainDelayMs: 0,
      closeApp: () => Promise.reject(new Error('pg-boss stop failed')),
      graceMs: 1_000,
      log: (message) => logged.push(message),
    });
    expect(code).toBe(1);
    expect(logged).toEqual(['shutdown failed']);
  });
});
