/** Public API of the database layer: the only file other code imports from `src/database`. */
export { createPrismaClient, createScopedClient, type PrismaClientOptions } from './create-prisma-client';
export { settingsOf, type DbSessionSettings } from './db-session';
export { PrismaModule } from './prisma.module';
export { PrismaService } from './prisma.service';
export { ActorChangedInTransactionError, TransactionRunner } from './transaction-runner';
export type { DbClient, TransactionOptions } from './transaction-runner';
export { isUuid, onlyUuids } from './uuid';
export { Prisma } from './generated/client';
export type { PrismaClient } from './generated/client';
export * from './generated/enums';
export * from './queries/kpi.queries';
export * from './queries/log-version.queries';
export * from './queries/identity.queries';
export * from './queries/purge.queries';
export * from './queries/log-lock.queries';
export * from './queries/sync-rows.queries';
