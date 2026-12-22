import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MalwareScanUnavailableError } from '../domain/errors';
import { ClamAvScanner, instreamFrames, verdictOf } from './clamav-scanner';

/** A stand-in clamd: reads one INSTREAM request and answers with `reply(bytes)`; records what it received. */
function fakeClamd(reply: (scanned: Buffer) => string | null) {
  const received: Buffer[] = [];
  const server: Server = createServer((socket: Socket) => {
    let buffered = Buffer.alloc(0);
    socket.on('data', (data: Buffer) => {
      buffered = Buffer.concat([buffered, data]);
      const scanned = complete(buffered);
      if (scanned === null) return;
      received.push(scanned);
      const answer = reply(scanned);
      if (answer !== null) socket.end(`${answer}\0`);
    });
  });
  return { server, received };
}

/** The bytes of a complete INSTREAM request, or null while it is still arriving. */
function complete(request: Buffer): Buffer | null {
  const command = 'zINSTREAM\0';
  if (request.length < command.length || request.subarray(0, command.length).toString('latin1') !== command) return null;
  const parts: Buffer[] = [];
  for (let at = command.length; at + 4 <= request.length; ) {
    const length = request.readUInt32BE(at);
    if (length === 0) return Buffer.concat(parts);
    if (at + 4 + length > request.length) return null;
    parts.push(request.subarray(at + 4, at + 4 + length));
    at += 4 + length;
  }
  return null;
}

const listen = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
};

describe('ClamAvScanner (clamd INSTREAM over TCP)', () => {
  const servers: Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
  });
  const start = async (reply: (scanned: Buffer) => string | null) => {
    const clamd = fakeClamd(reply);
    servers.push(clamd.server);
    return { ...clamd, scanner: new ClamAvScanner({ host: '127.0.0.1', port: await listen(clamd.server), idleTimeoutMs: 300 }) };
  };

  it('streams the whole file in length-prefixed chunks and reads OK as clean, FOUND as infected', async () => {
    const bytes = new Uint8Array(200_000).map((_, i) => i % 251);
    const { scanner, received } = await start((scanned) =>
      scanned.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND' : 'stream: OK',
    );
    expect(await scanner.scan(bytes)).toBe('CLEAN');
    expect(Buffer.compare(received[0] ?? Buffer.alloc(0), Buffer.from(bytes))).toBe(0);
    expect(await scanner.scan(new TextEncoder().encode('X5O!P%@AP EICAR test'))).toBe('INFECTED');
  });

  it('gives no verdict (MalwareScanUnavailableError) on a clamd error, silence, or no daemon at all', async () => {
    const limit = await start(() => 'INSTREAM size limit exceeded. ERROR');
    await expect(limit.scanner.scan(new Uint8Array(10))).rejects.toBeInstanceOf(MalwareScanUnavailableError);
    const silent = await start(() => null);
    await expect(silent.scanner.scan(new Uint8Array(10))).rejects.toMatchObject({ reason: 'clamd did not answer in time' });
    const closed = createServer();
    const port = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    const nobody = new ClamAvScanner({ host: '127.0.0.1', port, idleTimeoutMs: 300 });
    await expect(nobody.scan(new Uint8Array(10))).rejects.toBeInstanceOf(MalwareScanUnavailableError);
  });

  it('logs why there is no verdict on the server (refused connection: ECONNREFUSED), never in the answer', async () => {
    const closed = createServer();
    const port = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    const logger = { warn: vi.fn() };
    const scanner = new ClamAvScanner({ host: '127.0.0.1', port, idleTimeoutMs: 300, logger });
    const error: unknown = await scanner.scan(new Uint8Array(10)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MalwareScanUnavailableError);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ reason: expect.stringContaining('ECONNREFUSED'), port }), expect.any(String));
    // The reason stays on the error for the server log; files-problems.test.ts checks the 503 answer never shows it.
    expect((error as MalwareScanUnavailableError).reason).toContain('ECONNREFUSED');
  });

  it('frames an empty file as the command and the end mark only, and parses only real verdicts', () => {
    expect(Buffer.concat(instreamFrames(new Uint8Array(0))).toString('latin1')).toBe('zINSTREAM\0\0\0\0\0');
    expect(verdictOf('stream: OK\0')).toBe('CLEAN');
    expect(verdictOf('stream: Win.Test.EICAR_HDB-1 FOUND\0')).toBe('INFECTED');
    expect(verdictOf('stream: OK FOUND? no ERROR')).toBeNull();
    expect(verdictOf('')).toBeNull();
  });
});
