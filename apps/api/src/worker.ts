import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Logger } from 'pino';
import { AppModule } from './app.module';
import { runEntryPoint } from './bootstrap';
import { LOGGER, PinoNestLogger } from './common';
import type { AppConfig } from './platform/config';
import { RegisterIndexScanJob } from './modules/submittals';
import { JOB_QUEUE, JobsLifecycle, type JobQueue } from './platform/jobs';
import { onTerminate, shutdownGracefully } from './shutdown';
import { APP_VERSION } from './version';
import { HEARTBEAT_FILE, STALL_LIMIT_MS, startHeartbeat } from './worker-heartbeat';

/**
 * Worker entry point (`node dist/worker.js`): the same modules as the API without an HTTP server. In role `worker`
 * the job queue consumes every registered handler, applies the recurring schedules (each module's jobs.registration.ts)
 * and removes stored schedules no module declares any more.
 * Safe with several worker replicas (pg-boss hands each job to one of them, the poll queue keeps one waiting job, one
 * sync per file, an advisory lock per log); deployments keep one for memory (ADR-0014).
 * SIGTERM: pg-boss stops fetching, running jobs get SHUTDOWN_GRACE_SECONDS to finish, then the database closes.
 */
const startWorker = async (config: AppConfig): Promise<void> => {
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config, 'worker'), { bufferLogs: true });
  const logger = app.get<Logger>(LOGGER);
  app.useLogger(new PinoNestLogger(logger));
  await app.init();
  logger.info({ version: APP_VERSION }, 'worker started');
  // ADR-0029: bring every stale register index up to date at start-up (first fill, day change while stopped).
  await app.get<JobQueue>(JOB_QUEUE).send(RegisterIndexScanJob, {});
  const jobs = app.get(JobsLifecycle);
  const stopHeartbeat = startHeartbeat({
    queue: jobs,
    // No graceful stop: it would wait on the database that no longer answers. The restart policy starts a new worker.
    onStall: (stalledForMs) => {
      logger.error({ stalledForMs, limitMs: STALL_LIMIT_MS }, 'worker stalled: the job queue got no answer from the database; exiting');
      logger.flush();
      process.exit(1);
    },
    onWriteFailure: (error) =>
      logger.warn({ err: error, file: HEARTBEAT_FILE }, 'worker heartbeat cannot be written; the health check will report the worker unhealthy'),
    onWriteRestored: () => logger.info({ file: HEARTBEAT_FILE }, 'worker heartbeat written again'),
  });
  onTerminate(async (signal) => {
    logger.info({ signal }, 'worker shutting down');
    return shutdownGracefully({
      drainDelayMs: 0,
      // Jobs first (running ones finish with the database still open), then the modules and Prisma.
      closeApp: async () => {
        await jobs.stop();
        await app.close();
        stopHeartbeat();
      },
      graceMs: config.shutdownGraceSeconds * 1000,
      log: (message, fields) => logger.info(fields ?? {}, message),
    });
  });
};

runEntryPoint('worker', startWorker);
