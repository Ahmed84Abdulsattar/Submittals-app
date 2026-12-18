import { Logger } from '@nestjs/common';
import type { HealthProbe } from '../auth/ports';

/** A probe that has not answered after this long counts as failed (a hung database must not hang the probe). */
export const PROBE_TIMEOUT_MS = 5_000;
/** The answer waits no longer than this for the optional parts: a hung storage must not time out the ingress probe. */
const OPTIONAL_WAIT_MS = 500;
/** A part that stays down is logged again after this long, so an alert on error lines does not go quiet. */
const LOG_AGAIN_MS = 3_600_000;

export const isOptional = (probe: HealthProbe): boolean => probe.required === false;

const nameOf = (probe: HealthProbe, index: number): string => probe.name ?? `probe ${index + 1}`;

const withTimeout = (probe: HealthProbe): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('probe timed out')), PROBE_TIMEOUT_MS);
    probe.ping().then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** The names of the probes that failed; never their error text (it can hold a host name or a connection string). */
export async function failedProbes(probes: readonly HealthProbe[]): Promise<string[]> {
  const results = await Promise.allSettled(probes.map(withTimeout));
  return probes.flatMap((probe, i) => (results[i]?.status === 'rejected' ? [nameOf(probe, i)] : []));
}

/**
 * The parts the app can do without (the file storage). They are reported, never a reason to take the
 * API out of service. A slow check is answered with its last result and finishes in the background.
 */
export class OptionalParts {
  private readonly logger = new Logger('Health');
  private readonly down = new Set<HealthProbe>();
  private logged = { names: '', at: 0 };

  constructor(
    private readonly probes: readonly HealthProbe[],
    private readonly now: () => number = Date.now,
  ) {}

  async degraded(): Promise<string[]> {
    if (this.probes.length === 0) return [];
    let timer: NodeJS.Timeout | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, OPTIONAL_WAIT_MS);
    });
    await Promise.race([Promise.all(this.probes.map((p) => this.check(p))), enough]);
    clearTimeout(timer);
    const names = this.probes.flatMap((p, i) => (this.down.has(p) ? [nameOf(p, i)] : []));
    this.log(names.join(', '));
    return names;
  }

  private check(probe: HealthProbe): Promise<void> {
    return withTimeout(probe).then(
      () => void this.down.delete(probe),
      () => void this.down.add(probe),
    );
  }

  private log(names: string): void {
    const at = this.now();
    if (names === this.logged.names && (names === '' || at - this.logged.at < LOG_AGAIN_MS)) return;
    this.logged = { names, at };
    if (names === '') this.logger.log('Every part answers again');
    else this.logger.error(`Degraded, the app still works: ${names}`);
  }
}
