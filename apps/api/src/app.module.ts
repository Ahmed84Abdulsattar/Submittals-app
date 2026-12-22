import { type DynamicModule, Module } from '@nestjs/common';
import { CommonModule, type CommonOptions } from './common';
import { PrismaModule } from './database';
import { DOMAIN_PROBLEM_TABLES } from './domain-problems';
import { EDGE_PORT_MODULES, FEATURE_MODULES } from './feature-modules';
import { HealthProbesModule } from './health-probes.module';
import { ClockModule, PinnedDayClock, SystemClock, type Clock } from './platform/clock';
import { AppConfigModule, type AppConfig } from './platform/config';
import { EventsModule } from './platform/events';
import { JobsModule, type JobsModuleOptions, type ProcessRole } from './platform/jobs';

/** Maps the validated config onto the options of the shared HTTP layer (src/common). */
export const toCommonOptions = (config: AppConfig): CommonOptions => ({
  nodeEnv: config.env,
  cookieSecure: config.auth.cookieSecure,
  sessionIdleMinutes: config.auth.sessionIdleMinutes,
  sessionAbsoluteHours: config.auth.sessionAbsoluteHours,
  csrfSecret: config.auth.sessionSecret,
  allowedOrigins: config.http.allowedOrigins,
  docsEnabled: config.http.docsEnabled,
  logLevel: config.logLevel,
  hostPrefixedCookies: config.env === 'production',
  loginRateLimitPerIp: config.auth.loginRateLimitPerIp,
  trustProxy: config.http.trustProxy,
  portfolioMaxConcurrent: config.portfolio.maxConcurrent,
  portfolioMaxQueued: config.portfolio.maxQueued,
  portfolioQueueWaitMs: config.portfolio.queueWaitMs,
  portfolioExportMaxConcurrent: config.portfolio.exportMaxConcurrent,
});

/** The real clock, or (FIXED_TODAY, tests only; refused in production by the config) one with that business day pinned. */
export const clockFor = (config: AppConfig): Clock =>
  config.fixedToday === null
    ? new SystemClock(config.businessTimeZone)
    : new PinnedDayClock(config.fixedToday);

export interface AppModuleOverrides {
  /** Tests: a fixed clock (e.g. report date 2026-10-19). */
  readonly clock?: Clock;
  /** Tests: `in-memory` runs without PostgreSQL. */
  readonly jobsDriver?: JobsModuleOptions['driver'];
}

/**
 * Composition root shared by the API (main.ts, role `api`) and the worker (worker.ts, role `worker`), ADR-0014.
 * Order: platform (config, clock, events, database, jobs) → shared HTTP layer → bounded contexts.
 */
@Module({})
export class AppModule {
  static forRoot(config: AppConfig, role: ProcessRole, overrides: AppModuleOverrides = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AppConfigModule.forRoot(config),
        ClockModule.forRoot(overrides.clock ?? clockFor(config)),
        EventsModule,
        PrismaModule,
        JobsModule.forRoot({ role, driver: overrides.jobsDriver ?? 'pg-boss' }),
        CommonModule.forRoot(toCommonOptions(config), [...EDGE_PORT_MODULES, HealthProbesModule], DOMAIN_PROBLEM_TABLES),
        ...FEATURE_MODULES,
      ],
    };
  }
}
