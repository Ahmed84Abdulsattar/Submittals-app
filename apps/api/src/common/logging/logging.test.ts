import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { actorContext } from '../../platform/actor-context';
import { createLogger } from './logger';
import { PinoNestLogger } from './nest-logger';

/** Captures the JSON lines a logger writes. */
function capture(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  const lines = () =>
    chunks
      .join('')
      .split('\n')
      .filter((l) => l !== '')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { stream, lines };
}

describe('structured logs (D58)', () => {
  it('redacts tokens and secrets in every environment and e-mail addresses in production', () => {
    for (const nodeEnv of ['development', 'production'] as const) {
      const { stream, lines } = capture();
      const logger = createLogger({ logLevel: 'info', nodeEnv }, stream);
      logger.info({ to: ['a@innovogroup.com'], grant: { accessToken: 'tok', clientSecret: 's' } }, 'mail');
      const [line] = lines();
      expect(line?.['level']).toBe('info');
      expect(String(line?.['time'])).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(line?.['grant']).toEqual({ accessToken: '[redacted]', clientSecret: '[redacted]' });
      expect(line?.['to']).toEqual(nodeEnv === 'production' ? '[redacted]' : ['a@innovogroup.com']);
    }
  });

  it('routes Nest log calls (context, error stack) into pino', () => {
    const { stream, lines } = capture();
    const nest = new PinoNestLogger(createLogger({ logLevel: 'trace' }, stream));
    nest.log('worker started', 'Bootstrap');
    nest.error('job failed', 'Error: x\n    at y', 'Jobs');
    nest.warn({ queue: 'sync' }, 'Jobs');
    expect(lines().map((l) => [l['level'], l['context'], l['msg'] ?? l['queue']])).toEqual([
      ['info', 'Bootstrap', 'worker started'],
      ['error', 'Jobs', 'job failed'],
      ['warn', 'Jobs', 'sync'],
    ]);
    expect(lines()[1]?.['stack']).toContain('Error: x');
  });

  it('adds the request id, or the job and its id, to a line written inside that flow', () => {
    const { stream, lines } = capture();
    const logger = createLogger({ logLevel: 'info' }, stream);
    logger.info('outside');
    actorContext.runRequest(() => logger.info('in a use case'), 'req-12345678');
    actorContext.runAs({ kind: 'system', userId: null }, () => logger.info('in a job'), { job: 'a.b', jobId: 'j1' });
    actorContext.runRequest(() => logger.info({ requestId: 'given' }, 'explicit wins'), 'req-12345678');
    expect(lines().map((l) => [l['msg'], l['requestId'], l['jobId'], l['job']])).toEqual([
      ['outside', undefined, undefined, undefined],
      ['in a use case', 'req-12345678', undefined, undefined],
      ['in a job', undefined, 'j1', 'a.b'],
      ['explicit wins', 'given', undefined, undefined],
    ]);
  });
});
