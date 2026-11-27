import 'reflect-metadata';
import type { Server } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Logger } from 'pino';
import { AppModule, toCommonOptions } from './app.module';
import { runEntryPoint } from './bootstrap';
import { configureApp, LOGGER, PinoNestLogger, Readiness } from './common';
import type { AppConfig } from './platform/config';
import { JobsLifecycle } from './platform/jobs';
import { onTerminate, shutdownGracefully } from './shutdown';
import { APP_VERSION } from './version';

/** Production: after SIGTERM, keep answering for this long while /api/ready reports 503 (the ingress stops routing). */
const PRODUCTION_DRAIN_DELAY_MS = 3_000;

/** HTTP API entry point (`node dist/main.js`). Same build and image as the worker (ADR-0014). */
const startApi = async (config: AppConfig): Promise<void> => {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config, 'api'), {
    bodyParser: false,
    bufferLogs: true,
  });
  const logger = app.get<Logger>(LOGGER);
  app.useLogger(new PinoNestLogger(logger));
  configureApp(app, toCommonOptions(config), logger, APP_VERSION);
  await app.listen(config.http.port);
  logger.info({ port: config.http.port, version: APP_VERSION }, 'api listening');
  onTerminate(async (signal) => {
    logger.info({ signal }, 'api shutting down');
    return shutdownGracefully({
      markDraining: () => app.get(Readiness).markDraining(),
      drainDelayMs: config.env === 'production' ? PRODUCTION_DRAIN_DELAY_MS : 0,
      server: app.getHttpServer() as Server,
      // Jobs first (running ones finish with the database still open), then the modules and Prisma.
      closeApp: async () => {
        await app.get(JobsLifecycle).stop();
        await app.close();
      },
      graceMs: config.shutdownGraceSeconds * 1000,
      log: (message, fields) => logger.info(fields ?? {}, message),
    });
  });
};

runEntryPoint('api', startApi);
