import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { runEntryPoint } from './bootstrap';
import { RebuildRegisterIndex } from './modules/submittals';
import { actorContext } from './platform/actor-context';

/**
 * `node dist/register-index.js rebuild [--all]` (ADR-0029 section 9, the runbook step after `migrate`): builds the
 * register index of every stale log (`--all`: every log) as SYSTEM, one transaction per log, so no user waits for it after
 * a go-live. The worker does the same within minutes on its own; this only makes it happen before users arrive. Exit
 * code 0 when done, 64 on a wrong command line, 78 when the configuration is invalid, 1 on any other failure.
 */
const USAGE = 'usage: node dist/register-index.js rebuild [--all]';

runEntryPoint('register-index', async (config) => {
  const [command, ...rest] = process.argv.slice(2);
  if (command !== 'rebuild' || rest.some((arg) => arg !== '--all')) {
    console.error(USAGE);
    process.exitCode = 64;
    return;
  }
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(config, 'api'), { logger: ['error', 'warn'] });
  try {
    await app.init();
    const rebuild = app.get(RebuildRegisterIndex, { strict: false });
    const scope = rest.includes('--all') ? 'all' : 'stale';
    const result = await actorContext.runAsSystem(() =>
      rebuild.execute(scope, ({ projectId, logType }) => console.log(`building ${projectId} ${logType}`)),
    );
    console.log(`Register index: ${result.built} of ${result.logs} logs built.`);
  } finally {
    await app.close();
  }
});
