import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { actorContext } from '../platform/actor-context';
import { sameSettings, settingsOf, type DbSessionSettings } from './db-session';
import type { Prisma, PrismaClient } from './generated/client';
import { PrismaService } from './prisma.service';
import { applySessionSettings } from './queries/session.queries';

/** Prisma client or the client of the running transaction: what repositories query through. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

export interface TransactionOptions {
  /** Default ReadCommitted: the row_key unique index and the other unique indexes guard races. */
  readonly isolationLevel?: Prisma.TransactionIsolationLevel;
  /** Milliseconds before the transaction is rolled back. A sync of 1,500 rows needs a generous value. */
  readonly timeoutMs?: number;
  /** Milliseconds to wait for a connection from the pool. */
  readonly maxWaitMs?: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_WAIT_MS = 10_000;

/** The open transaction and the row-level security settings it was started with. */
interface Ambient {
  readonly tx: Prisma.TransactionClient;
  readonly settings: DbSessionSettings;
}

/** A transaction cannot change who it runs for: e.g. `runAsSystem` must wrap the transaction, not run inside it. */
export class ActorChangedInTransactionError extends Error {
  constructor() {
    super('The actor changed inside an open transaction: switch the actor (e.g. runAsSystem) before TransactionRunner.run.');
    this.name = 'ActorChangedInTransactionError';
  }
}

/**
 * Runs a use case in one database transaction and makes it ambient: repositories call {@link current} and get the open
 * transaction when there is one (e.g. a sync upserts rows, reconciles corrections and writes the run in one commit,
 * ADR-0008), otherwise the scoped client. A nested `run` joins the outer transaction; any error rolls everything back.
 * Every transaction starts with the actor's row-level security settings (ADR-0019).
 */
@Injectable()
export class TransactionRunner {
  private readonly store = new AsyncLocalStorage<Ambient>();

  constructor(private readonly prisma: PrismaService) {}

  /** The client to query through: the ambient transaction, else the scoped client (one transaction per operation). */
  current(): DbClient {
    const ambient = this.store.getStore();
    if (ambient === undefined) return this.prisma.client;
    if (!sameSettings(ambient.settings, settingsOf(actorContext.current()))) throw new ActorChangedInTransactionError();
    return ambient.tx;
  }

  async run<T>(work: (db: Prisma.TransactionClient) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
    const settings = settingsOf(actorContext.current());
    const outer = this.store.getStore();
    if (outer !== undefined) {
      if (!sameSettings(outer.settings, settings)) throw new ActorChangedInTransactionError();
      return work(outer.tx);
    }
    return this.prisma.base.$transaction(
      async (tx) => {
        await applySessionSettings(tx, settings);
        return this.store.run({ tx, settings }, () => work(tx));
      },
      {
        ...(options.isolationLevel === undefined ? {} : { isolationLevel: options.isolationLevel }),
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        // D68: a busy pool refuses fast (P2028 -> 503 SERVICE_BUSY + Retry-After) rather than queueing requests for 10 s.
        maxWait: options.maxWaitMs ?? this.prisma.poolWaitMs ?? DEFAULT_MAX_WAIT_MS,
      },
    );
  }
}
