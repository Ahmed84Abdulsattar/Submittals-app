import { defineJob } from '../../../platform/jobs';
import type { SourceFilesGonePayload } from '../../integrations/sharepoint';
import type { SharePointVersion } from './share-point-version';

/** The jobs of `importing` and their schedules (ADR-0014). Handlers: jobs.registration.ts. */

/**
 * The sync job of one SharePoint file version. Concurrency `one-active` per source file reference; the project-level
 * serialisation is the advisory lock inside the sync transaction (the API and the worker are separate processes).
 */
export const SyncFileJob = defineJob<SharePointVersion>('importing.sync-file', { concurrency: 'one-active' });

/**
 * Notes which files left their watched SharePoint folder (admins see them on the Import page); their data stays live.
 * After a full listing, every known item that is not in it left too (ADR-0008 A4).
 */
export const MarkGoneFilesJob = defineJob<SourceFilesGonePayload>('importing.mark-gone-files');

/** Deletes the row warnings and skipped rows of long-replaced files. */
export const PruneRunDetailsJob = defineJob<Record<string, never>>('importing.prune-run-details', {
  concurrency: 'one-waiting-one-active',
});
export const PRUNE_RUN_DETAILS_CRON = '10 3 * * *';

/** Forgets replaced and refused file versions. */
export const PruneFileHistoryJob = defineJob<Record<string, never>>('importing.prune-file-history', {
  concurrency: 'one-waiting-one-active',
});
/** After the run details (03:10) and before the next sweep of kept copies (02:40 the next night). */
export const PRUNE_FILE_HISTORY_CRON = '25 3 * * *';

/** Deletes kept copies of log files nobody uses. */
export const SweepUploadsJob = defineJob<Record<string, never>>('importing.sweep-uploads', {
  concurrency: 'one-waiting-one-active',
});
/** At night; the hour is not a business rule, so the cron's time zone does not matter. */
export const SWEEP_UPLOADS_CRON = '40 2 * * *';
