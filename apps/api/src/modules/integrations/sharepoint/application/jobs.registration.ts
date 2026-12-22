import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../platform/config';
import { JOB_REGISTRY, type JobRegistry } from '../../../../platform/jobs';
import { pollCron } from '../domain/poll-schedule';
import { PollSharePoint } from './jobs';
import { PollFolders } from './poll-folders.use-case';

/** Registers the handlers and schedules of the SharePoint integration (API and worker both collect them; only the worker runs them). */
@Injectable()
export class SharePointJobsRegistration implements OnModuleInit {
  private readonly logger = new Logger('SharePointPoll');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PollFolders) private readonly poll: PollFolders,
  ) {}

  onModuleInit(): void {
    if (!this.config.sharepoint.enabled) return;
    this.registry.handle(PollSharePoint, async () => {
      const result = await this.poll.run();
      if (result.changed > 0) this.logger.log(`${result.changed} changed file(s) announced`);
    });
    this.registry.schedule(PollSharePoint, pollCron(this.config.sharepoint.pollMinutes), { reason: 'schedule' });
  }
}
