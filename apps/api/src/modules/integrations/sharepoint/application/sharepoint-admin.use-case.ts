import { Inject, Injectable } from '@nestjs/common';
import { LOG_TYPES, syncHealthOf, type LogType, type SyncHealth } from '@innovo/domain';
import { CLOCK, type Clock } from '../../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../../platform/config';
import { SharePointDisabledError } from '../domain/errors';
import { JOB_QUEUE, type JobQueue } from '../../../../platform/jobs';
import { PollSharePoint } from './jobs';
import {
  INTEGRATION_STATE,
  LAST_POLL_STATE_KEY,
  SHAREPOINT_SIGN_IN,
  type DeviceCodeChallenge,
  type IntegrationStateStore,
  type SharePointSignIn,
  type SignInStatus,
} from './ports';

export interface SharePointStatus {
  readonly enabled: boolean;
  /** Null when SharePoint sync is off. Never carries a secret. */
  readonly auth: 'delegated' | 'app' | null;
  readonly signIn: SignInStatus;
  /** The signed-in Microsoft account: not recorded, always null for now. */
  readonly account: string | null;
  readonly lastPollAt: string | null;
  /** Whether the sync still runs; null when it is off. */
  readonly health: SyncHealth | null;
  readonly folders: readonly { readonly logType: LogType; readonly path: string }[];
}

/** The configured folder of each log type, in log-type order; a log type without a folder (AB is optional) is left out. */
function watchedFolders(folders: Readonly<Partial<Record<LogType, string>>>): SharePointStatus['folders'] {
  return LOG_TYPES.flatMap((logType) => {
    const path = folders[logType];
    return path === undefined || path === '' ? [] : [{ logType, path }];
  });
}

/** What an admin does with the integration: see its state, start the one-time sign-in (delegated mode), poll now. */
@Injectable()
export class SharePointAdmin {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SHAREPOINT_SIGN_IN) private readonly signIn: SharePointSignIn,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(INTEGRATION_STATE) private readonly state: IntegrationStateStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async status(): Promise<SharePointStatus> {
    const { sharepoint } = this.config;
    const [signIn, lastPollAt] = await Promise.all([this.signIn.status(), this.state.get(LAST_POLL_STATE_KEY)]);
    const signedIn = signIn.state === 'SIGNED_IN' || signIn.state === 'NOT_REQUIRED';
    return {
      enabled: sharepoint.enabled,
      auth: sharepoint.enabled ? sharepoint.auth : null,
      signIn,
      account: null,
      lastPollAt,
      health: sharepoint.enabled ? syncHealthOf({ signedIn, lastPollAt, pollMinutes: sharepoint.pollMinutes, now: this.clock.now() }) : null,
      folders: sharepoint.enabled ? watchedFolders(sharepoint.folders) : [],
    };
  }

  startSignIn(): Promise<DeviceCodeChallenge> {
    return this.signIn.start();
  }

  /** Queues a poll (the worker runs it); a poll already waiting absorbs this one. */
  async pollNow(): Promise<void> {
    if (!this.config.sharepoint.enabled) throw new SharePointDisabledError();
    await this.queue.send(PollSharePoint, { reason: 'schedule' }, { key: 'manual' });
  }
}
