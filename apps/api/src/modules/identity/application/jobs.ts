import { defineJob } from '../../../platform/jobs';

/** The jobs of `identity` and their schedules (ADR-0014). Handlers: jobs.registration.ts. */

/** Forgets old sessions and sign-in attempts, every night. */
export const PruneSignInHistoryJob = defineJob<Record<string, never>>('identity.prune-sign-in-history', {
  concurrency: 'one-waiting-one-active',
});
export const PRUNE_SIGN_IN_HISTORY_CRON = '10 2 * * *';
