import { PrismaPg } from '@prisma/adapter-pg';
import { settingsOf, type DbSessionSettings } from './db-session';
import { PrismaClient } from './generated/client';
import { applySessionSettings } from './queries/session.queries';
import type { Actor } from '../platform/actor-context';

export interface PrismaClientOptions {
  /**
   * `SYSTEM`: every connection of the pool starts with `app.user_role = SYSTEM` (startup option). Only for the
   * seed and maintenance CLIs that run as the migrator role, whose tables FORCE row-level security (ADR-0019).
   */
  readonly sessionRole?: 'SYSTEM';
  /** Production: errors without the query and its arguments, so logs never carry row values (security review). */
  readonly minimalErrors?: boolean;
  /** D68: connections of the pool (pg's default is 10). */
  readonly poolMax?: number;
  /**
   * D68: milliseconds to wait for a free connection, both for the pool and for starting a transaction (Prisma
   * `maxWait`, P2028 when it runs out); default 10 s. The API sets DATABASE_POOL_WAIT_MS so a busy pool fails fast.
   */
  readonly poolWaitMs?: number;
}

/**
 * Defaults of every transaction that does not pass its own (TransactionRunner does). They matter for the batch
 * transaction the scoped client opens around each standalone operation (ADR-0019): Prisma's defaults (2 s to get a
 * connection, 5 s to finish) would turn a busy pool or a long query (KPI refresh, export) into an error, where a plain
 * query used to wait in the pool and run without a time limit.
 */
const TRANSACTION_DEFAULTS = { maxWait: 10_000, timeout: 120_000 } as const;
const DEFAULT_POOL_MAX = 10;

/** Prisma 7 talks to PostgreSQL through the `pg` driver adapter. One factory so the app, seed and tests build it alike. */
export function createPrismaClient(connectionString: string, options: PrismaClientOptions = {}): PrismaClient {
  // UTC session: the pg adapter writes a DateTime as its UTC clock time without a zone and reads timestamptz without
  // its offset, so on a server whose time zone is not UTC (an on-premise or local PostgreSQL in Asia/Dubai) every
  // stored instant and every database now() would be 4 hours off. Business days use the app's business time zone.
  const role = options.sessionRole === undefined ? '' : ` -c app.user_role=${options.sessionRole}`;
  const startup = { options: `-c TimeZone=UTC${role}` };
  const maxWait = options.poolWaitMs ?? TRANSACTION_DEFAULTS.maxWait;
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: options.poolMax ?? DEFAULT_POOL_MAX, connectionTimeoutMillis: maxWait, ...startup }),
    transactionOptions: { ...TRANSACTION_DEFAULTS, maxWait },
    ...(options.minimalErrors === true ? { errorFormat: 'minimal' as const } : {}),
  });
}

/**
 * The client repositories use outside a transaction (ADR-0019): every standalone operation (model queries and raw
 * SQL) runs as a batch transaction `[set_config(app.user_id, app.user_role), operation]`, the values taken from the
 * actor of the CALLER at call time. A per-transaction setting (not a per-connection one) is required because Prisma
 * batches `findUnique` calls of concurrent requests into one query outside transactions; inside a transaction they are
 * only batched with the same transaction. Interactive transactions must start from `base` (TransactionRunner), never
 * from this client: an operation of this client always opens its own transaction.
 */
export function createScopedClient(base: PrismaClient, actorOf: () => Actor): PrismaClient {
  const scoped = base.$extends({
    name: 'actor-session-settings',
    query: {
      async $allOperations({ args, query }) {
        const settings: DbSessionSettings = settingsOf(actorOf());
        const [, result] = await base.$transaction([applySessionSettings(base, settings), query(args)]);
        return result;
      },
    },
  });
  // The extension only wraps queries: the model and raw API is the PrismaClient's, unchanged.
  return scoped as unknown as PrismaClient;
}

export type { PrismaClient };
