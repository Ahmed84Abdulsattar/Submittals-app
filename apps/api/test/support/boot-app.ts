import 'reflect-metadata';
import type { INestApplication, Type } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { Logger } from 'pino';
import { AppModule, toCommonOptions } from '../../src/app.module';
import { LOGGER, configureApp, createLogger, type CommonOptions } from '../../src/common';
import type { Clock } from '../../src/platform/clock';
import type { AppConfig } from '../../src/platform/config';

/** The version the test apps report (x-app-version, /health). */
const TEST_VERSION = '0.0.0-test';

export interface AppModuleBoot {
  /** The business clock; the configured one when absent. */
  readonly clock?: Clock;
  /** Provider overrides before the module is compiled. */
  readonly configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/** The whole API as the api process boots it (jobs in memory), with the HTTP setup of production. */
export async function bootAppModule(config: AppConfig, boot: AppModuleBoot = {}): Promise<INestApplication> {
  const overrides = boot.clock === undefined ? { jobsDriver: 'in-memory' as const } : { jobsDriver: 'in-memory' as const, clock: boot.clock };
  const builder = Test.createTestingModule({ imports: [AppModule.forRoot(config, 'api', overrides)] });
  const moduleRef = await (boot.configure?.(builder) ?? builder).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app, toCommonOptions(config), app.get<Logger>(LOGGER), TEST_VERSION);
  await app.init();
  return app;
}

/** One test module (a controller, its use cases and stubbed ports) behind the common HTTP layer. */
export async function bootModule(module: Type, options: CommonOptions): Promise<INestApplication> {
  const app = (await Test.createTestingModule({ imports: [module] }).compile()).createNestApplication();
  configureApp(app, options, createLogger(options), TEST_VERSION);
  await app.init();
  return app;
}
