import { Global, Module, type DynamicModule, type ModuleMetadata, type Provider } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/auth.guard';
import { SessionCookies } from './auth/session-cookie';
import { ConcurrencyGate } from './http/concurrency-gate';
import { HealthController, Readiness } from './http/health.controller';
import { DEFAULT_QUEUE_WAIT_MS, EXPORT_MAX_QUEUED, PORTFOLIO_EXPORT_GATE, PORTFOLIO_GATE } from './http/heavy-route';
import { LOGGER, createLogger } from './logging/logger';
import { COMMON_OPTIONS, type CommonOptions } from './options';
import { ProblemFilter } from './problem/problem.filter';

/**
 * The shared HTTP layer: global auth guard, problem+json filter, logger, session cookies, `GET /api/health` and `GET /api/ready`.
 *
 * `imports` must provide (and export) the `SESSION_STORE` and `PROJECT_ACCESS` ports (the users/auth and projects
 * modules, backed by the database module) and may provide `HEALTH_PROBES`.
 */
/** D68: the process-wide gates of the heavy portfolio routes and of the portfolio export. */
function portfolioGates(options: CommonOptions): Provider[] {
  const queueTimeoutMs = options.portfolioQueueWaitMs ?? DEFAULT_QUEUE_WAIT_MS;
  return [
    {
      provide: PORTFOLIO_GATE,
      useValue: new ConcurrencyGate({ maxConcurrent: options.portfolioMaxConcurrent ?? 2, maxQueued: options.portfolioMaxQueued ?? 4, queueTimeoutMs }),
    },
    {
      provide: PORTFOLIO_EXPORT_GATE,
      useValue: new ConcurrencyGate({ maxConcurrent: options.portfolioExportMaxConcurrent ?? 1, maxQueued: EXPORT_MAX_QUEUED, queueTimeoutMs }),
    },
  ];
}

@Global()
@Module({})
export class CommonModule {
  static forRoot(options: CommonOptions, imports: ModuleMetadata['imports'] = []): DynamicModule {
    return {
      module: CommonModule,
      imports,
      controllers: [HealthController],
      providers: [
        { provide: COMMON_OPTIONS, useValue: options },
        { provide: LOGGER, useFactory: () => createLogger(options) },
        SessionCookies,
        Readiness,
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
        ...portfolioGates(options),
      ],
      exports: [COMMON_OPTIONS, LOGGER, SessionCookies, Readiness, PORTFOLIO_GATE, PORTFOLIO_EXPORT_GATE],
    };
  }
}
