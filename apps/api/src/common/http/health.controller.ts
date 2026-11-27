import { Controller, Get, Inject, Injectable, Optional, Res } from '@nestjs/common';
import { PROBLEM_TITLES, type HealthResponse, type ProblemDetails } from '@innovo/contracts';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { HEALTH_PROBES, type HealthProbe } from '../auth/ports';

/** A probe that has not answered after this long counts as failed (a hung database must not hang the probe). */
export const PROBE_TIMEOUT_MS = 5_000;

/** Readiness switch: off once SIGTERM arrives, so the ingress stops routing new requests here while open ones finish. */
@Injectable()
export class Readiness {
  private draining = false;

  markDraining(): void {
    this.draining = true;
  }

  get isDraining(): boolean {
    return this.draining;
  }
}

const withTimeout = (probe: HealthProbe): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('probe timed out')), PROBE_TIMEOUT_MS);
    probe.ping().then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** The names of the probes that failed; never their error text (it can hold a host name or a connection string). */
async function failedProbes(probes: readonly HealthProbe[]): Promise<string[]> {
  const results = await Promise.allSettled(probes.map(withTimeout));
  return probes.flatMap((probe, i) => (results[i]?.status === 'rejected' ? [probe.name ?? `probe ${i + 1}`] : []));
}

const notReady = (detail: string): ProblemDetails => ({
  type: 'about:blank',
  title: PROBLEM_TITLES.INTERNAL,
  status: 503,
  code: 'INTERNAL',
  detail,
});

/**
 * `GET /api/health`: liveness (the process answers; no dependency is checked, so a database outage does not restart
 * every container). `GET /api/ready`: readiness for the ingress and the deploy script: PostgreSQL and the file storage
 * answer and the process is not shutting down; 503 problem+json otherwise.
 */
@Controller()
export class HealthController {
  constructor(
    @Inject(Readiness) private readonly readiness: Readiness,
    @Optional() @Inject(HEALTH_PROBES) private readonly probes?: readonly HealthProbe[],
  ) {}

  @Public()
  @Get('health')
  check(): HealthResponse {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<HealthResponse | ProblemDetails> {
    const failed = this.readiness.isDraining ? ['shutting down'] : await failedProbes(this.probes ?? []);
    if (failed.length === 0) return { status: 'ok' };
    response.status(503).type('application/problem+json');
    return notReady(`Not ready: ${failed.join(', ')}.`);
  }
}
