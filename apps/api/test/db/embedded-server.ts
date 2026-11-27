import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export interface RunningServer {
  /** Connection string of an empty database. */
  readonly url: string;
  stop(): Promise<void>;
}

/** A free TCP port chosen by the OS. */
function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolvePort(port));
    });
  });
}

/**
 * Real PostgreSQL 16 without Docker or admin rights (npm `embedded-postgres`): a throw-away cluster in the temp
 * directory on a free port. Used by the integration tests when Docker is not available, so multi-connection and pg-boss
 * tests run against a real server.
 */
export async function startEmbeddedServer(): Promise<RunningServer> {
  const port = await freePort();
  const databaseDir = mkdtempSync(join(tmpdir(), 'innovo-test-pg-'));
  const server = new EmbeddedPostgres({
    databaseDir,
    user: 'innovo',
    password: 'innovo',
    port,
    persistent: false,
    // As production (Azure PostgreSQL: UTF8): on Windows initdb would pick WIN1252 from the system locale, and text
    // outside it (e.g. hostile file names) would fail with 22P05. Locale C: byte order, no OS collation dependency.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // Throw-away cluster: durability is irrelevant, speed is not.
    postgresFlags: ['-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'],
    onLog: () => undefined,
    onError: () => undefined,
  });
  await server.initialise();
  await server.start();
  await server.createDatabase('innovo_test');
  return {
    url: `postgresql://innovo:innovo@127.0.0.1:${port}/innovo_test`,
    stop: async () => {
      await server.stop();
      rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}
