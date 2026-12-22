import { connect } from 'node:net';
import type { Logger } from 'pino';
import type { MalwareScanPort } from '../application/malware-scan-port';
import { MalwareScanUnavailableError } from '../domain/errors';
import type { ScanVerdict } from '../domain/malware';

export interface ClamAvOptions {
  readonly host: string;
  readonly port: number;
  /** Milliseconds without any traffic before the scan is given up (a 50 MB file takes clamd a few seconds). */
  readonly idleTimeoutMs?: number;
  /** Where a scan without a verdict is logged with its reason (the client only learns that the scanner is unavailable). */
  readonly logger?: Pick<Logger, 'warn'>;
}

const CHUNK_BYTES = 64 * 1024;
/** A clamd reply is one short line; anything longer is not clamd. */
const MAX_REPLY_BYTES = 4096;

/**
 * clamd's INSTREAM command (the NUL-terminated `z` form): `zINSTREAM\0`, then chunks of a 4-byte big-endian length and
 * the bytes, then a zero length. The chunks are views of `bytes`, not copies.
 */
export function instreamFrames(bytes: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [Buffer.from('zINSTREAM\0', 'latin1')];
  for (let at = 0; at < bytes.byteLength; at += CHUNK_BYTES) {
    const chunk = bytes.subarray(at, Math.min(at + CHUNK_BYTES, bytes.byteLength));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(chunk.byteLength);
    frames.push(length, Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
  }
  frames.push(Buffer.alloc(4));
  return frames;
}

/** clamd's answer: `stream: OK`, `stream: <signature> FOUND`; anything else (`... ERROR`, nothing) is no verdict. */
export function verdictOf(reply: string): ScanVerdict | null {
  const text = reply.replace(/\0+$/, '').trim();
  if (text === 'stream: OK') return 'CLEAN';
  if (/^stream: .+ FOUND$/.test(text)) return 'INFECTED';
  return null;
}

/**
 * `MALWARE_SCAN_DRIVER=clamav`: streams each upload to a clamd daemon over TCP (INSTREAM) with node:net only, no
 * dependency (owner decision 21 Dec 2026). No verdict (refused connection, timeout, clamd error such as a stream larger
 * than its StreamMaxLength) throws `MalwareScanUnavailableError`, so nothing unscanned gets through.
 */
export class ClamAvScanner implements MalwareScanPort {
  readonly scanning = true;

  constructor(private readonly options: ClamAvOptions) {}

  async scan(bytes: Uint8Array): Promise<ScanVerdict> {
    try {
      const reply = await this.exchange(bytes);
      const verdict = verdictOf(reply);
      if (verdict === null) throw new MalwareScanUnavailableError(`clamd answered "${reply.slice(0, 200).trim()}"`);
      return verdict;
    } catch (error) {
      if (error instanceof MalwareScanUnavailableError) {
        const { host, port } = this.options;
        this.options.logger?.warn({ reason: error.reason, host, port, bytes: bytes.byteLength }, 'malware scan gave no verdict');
      }
      throw error;
    }
  }

  private exchange(bytes: Uint8Array): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host: this.options.host, port: this.options.port });
      const received: Buffer[] = [];
      let size = 0;
      const settle = (error: string | null) => {
        socket.destroy();
        if (error === null) resolve(Buffer.concat(received).toString('utf8'));
        else reject(new MalwareScanUnavailableError(error));
      };
      socket.setTimeout(this.options.idleTimeoutMs ?? 30_000, () => settle('clamd did not answer in time'));
      socket.on('error', (error) => settle(error.message));
      socket.on('connect', () => instreamFrames(bytes).forEach((frame) => socket.write(frame)));
      socket.on('data', (data: Buffer) => {
        received.push(data);
        size += data.byteLength;
        if (size > MAX_REPLY_BYTES) settle('clamd sent an over-long answer');
        else if (data.includes(0)) settle(null);
      });
      socket.on('end', () => settle(null));
    });
  }
}
