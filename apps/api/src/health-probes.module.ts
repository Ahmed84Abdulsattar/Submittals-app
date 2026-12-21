import { hostname } from 'node:os';
import { Module } from '@nestjs/common';
import { HEALTH_PROBES, type HealthProbe } from './common';
import { PrismaService } from './database';
import { FilesModule, STORAGE_PORT, type StoragePort } from './modules/files';

/** Storage is written at most this often per process; a probe in between reuses the last answer. */
const STORAGE_CHECK_INTERVAL_MS = 60_000;
const PROBE_BYTES = new TextEncoder().encode('ready');

/**
 * The probe file of one process: the API replicas share the storage, and with one key for all of them one replica's
 * delete made another's read back fail (a false "degraded: storage"). Host name and process id, reduced to the
 * characters a storage key segment allows.
 */
export function probeKeyOf(host: string, pid: number): string {
  const safeHost = host.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63) || 'host';
  return `health/ready-probe-${safeHost}-${pid}.txt`;
}

/** Round trip through the StoragePort (put, get, delete): proves the volume or the Azure container is writable. */
export function storageProbe(storage: StoragePort, now: () => number = Date.now, key: string = probeKeyOf(hostname(), process.pid)): HealthProbe {
  let last: { at: number; result: Promise<void> } | null = null;
  const roundTrip = async (): Promise<void> => {
    await storage.put(key, PROBE_BYTES, 'text/plain');
    if ((await storage.get(key)) === null) throw new Error('storage probe file not read back');
    await storage.delete(key);
  };
  return {
    name: 'storage',
    required: false,
    ping: () => {
      const at = now();
      const current = last !== null && at - last.at < STORAGE_CHECK_INTERVAL_MS ? last : { at, result: roundTrip() };
      if (current !== last) {
        last = current;
        // A failure is not cached: the next probe tries again.
        current.result.catch(() => {
          if (last === current) last = null;
        });
      }
      return current.result;
    },
  };
}

/**
 * Composition-root binding of the `HEALTH_PROBES` port of src/common: `GET /api/ready` needs PostgreSQL; it reports, but
 * does not need, a writable file storage. Lives here because src/database must not import src/common (ADR-0014 boundaries).
 */
@Module({
  imports: [FilesModule],
  providers: [
    {
      provide: HEALTH_PROBES,
      inject: [PrismaService, STORAGE_PORT],
      useFactory: (prisma: PrismaService, storage: StoragePort): readonly HealthProbe[] => [
        {
          name: 'database',
          ping: async () => {
            await prisma.client.$queryRaw`SELECT 1`;
          },
        },
        storageProbe(storage),
      ],
    },
  ],
  exports: [HEALTH_PROBES],
})
export class HealthProbesModule {}
