import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Logger } from 'pino';
import { AppModule } from './app.module';
import { runEntryPoint } from './bootstrap';
import { LOGGER, PinoNestLogger } from './common';
import type { AppConfig } from './platform/config';
import { JobsLifecycle } from './platform/jobs';
import { onTerminate, shutdownGracefully } from './shutdown';
import { APP_VERSION } from './version';
import { startHeartbeat } from './worker-heartbeat';

/**
 * Worker entry point (`node dist/worker.js`): the same modules as the API without an HTTP server. In role `worker`
 * the job queue consumes every registered handler and applies the recurring schedules (SharePoint poll, reminders).
 * Scale by running more worker containers; pg-boss hands each job to one of them (ADR-0014).
 * SIGTERM: pg-boss stops fetching, running jobs get SHUTDOWN_GRACE_SECONDS to finish, then the database closes.
 */
const startWorker = async (config: AppConfig): Promise<void> => {
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config, 'worker'), { bufferLogs: true });
  const logger = app.get<Logger>(LOGGER);
  app.useLogger(new PinoNestLogger(logger));
  await app.init();
  logger.info({ version: APP_VERSION }, 'worker started');
  const stopHeartbeat = startHeartbeat();
  onTerminate(async (signal) => {
    logger.info({ signal }, 'worker shutting down');
    return shutdownGracefully({
      drainDelayMs: 0,
      // Jobs first (running ones finish with the database still open), then the modules and Prisma.
      closeApp: async () => {
        await app.get(JobsLifecycle).stop();
        await app.close();
        stopHeartbeat();
      },
      graceMs: config.shutdownGraceSeconds * 1000,
      log: (message, fields) => logger.info(fields ?? {}, message),
    });
  });
};

runEntryPoint('worker', startWorker);
