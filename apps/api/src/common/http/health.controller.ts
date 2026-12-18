import { Controller, Get, Inject, Injectable, Optional, Res } from '@nestjs/common';
import { PROBLEM_TITLES, type HealthResponse, type ProblemDetails } from '@innovo/contracts';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { HEALTH_PROBES, type HealthProbe } from '../auth/ports';
import { OptionalParts, failedProbes, isOptional } from './health-checks';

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

const notReady = (detail: string): ProblemDetails => ({
  type: 'about:blank',
  title: PROBLEM_TITLES.INTERNAL,
  status: 503,
  code: 'INTERNAL',
  detail,
});

/**
 * `GET /api/health`: liveness (the process answers; no dependency is checked, so a database outage does not restart
 * every container). `GET /api/ready`: readiness for the ingress and the deploy script: PostgreSQL answers and the process
 * is not shutting down; 503 problem+json otherwise. Parts the app works without only show as `degraded` (and in the log).
 */
@Controller()
export class HealthController {
  private readonly required: readonly HealthProbe[];
  private readonly optional: OptionalParts;

  constructor(
    @Inject(Readiness) private readonly readiness: Readiness,
    @Optional() @Inject(HEALTH_PROBES) probes: readonly HealthProbe[] = [],
  ) {
    this.required = probes.filter((p) => !isOptional(p));
    this.optional = new OptionalParts(probes.filter(isOptional));
  }

  @Public()
  @Get('health')
  check(): HealthResponse {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<HealthResponse | ProblemDetails> {
    const failed = this.readiness.isDraining ? ['shutting down'] : await failedProbes(this.required);
    if (failed.length === 0) {
      const degraded = await this.optional.degraded();
      return degraded.length === 0 ? { status: 'ok' } : { status: 'ok', degraded };
    }
    response.status(503).type('application/problem+json');
    return notReady(`Not ready: ${failed.join(', ')}.`);
  }
}
