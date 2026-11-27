import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { actorContext } from '../platform/actor-context';
import { APP_CONFIG, type AppConfig } from '../platform/config';
import { createPrismaClient, createScopedClient } from './create-prisma-client';
import type { PrismaClient } from './generated/client';

/**
 * The one Prisma client of the app (shared by the API and the worker). Repositories in `infrastructure/` of each module
 * use it, usually through {@link TransactionRunner} so a use case can span several writes in one transaction.
 *
 * Row-level security (ADR-0019): `client` sets the caller's `app.user_id` / `app.user_role` around every standalone
 * operation; `base` is the raw client, used only by TransactionRunner to open interactive transactions (which set the
 * same values as their first statement) and for connect / disconnect.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly base: PrismaClient;
  readonly client: PrismaClient;
  /** D68: how long an interactive transaction waits for a connection (DATABASE_POOL_WAIT_MS). */
  readonly poolWaitMs?: number;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.poolWaitMs = config.database.poolWaitMs;
    this.base = createPrismaClient(config.database.url, {
      minimalErrors: config.env === 'production',
      poolMax: config.database.poolMax,
      poolWaitMs: config.database.poolWaitMs,
    });
    this.client = createScopedClient(this.base, () => actorContext.current());
  }

  async onModuleInit(): Promise<void> {
    await this.base.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.base.$disconnect();
  }
}
