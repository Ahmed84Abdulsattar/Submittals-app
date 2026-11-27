import type { Prisma, PrismaClient } from '../generated/client';
import type { DbSessionSettings } from '../db-session';

/**
 * The statement that starts every transaction of the app (ADR-0019): both values are bound parameters and
 * `is_local = true`, so they end with the transaction and a pooled connection never carries them to the next request.
 */
export function applySessionSettings(
  db: PrismaClient | Prisma.TransactionClient,
  settings: DbSessionSettings,
): Prisma.PrismaPromise<number> {
  return db.$executeRaw`SELECT set_config('app.user_id', ${settings.userId}, true), set_config('app.user_role', ${settings.role}, true)`;
}
