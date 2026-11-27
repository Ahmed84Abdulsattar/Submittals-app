import { defineJob } from '../../../../platform/jobs';

/** Recurring poll of the watched folders; a second poll while one waits is dropped (docs/02 §6). */
export const PollSharePoint = defineJob<{ readonly reason: 'schedule' }>('integrations/sharepoint.poll', {
  concurrency: 'one-waiting-one-active',
  retryLimit: 0,
});
