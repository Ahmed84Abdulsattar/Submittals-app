import type { MonthReportIssue } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { isoDateIn } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { ProjectImportOverview } from '../../importing';
import { ProjectIssues } from '../../issues';
import { BUSINESS_DAY, type BusinessDay, type ImportState, type ReportIssues } from '../application/month-report.ports';

@Injectable()
export class ConfiguredBusinessDay implements BusinessDay {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  of(instant: string): string {
    return isoDateIn(new Date(instant), this.config.businessTimeZone);
  }
}

/** The issues naming a project, through the public API of `issues`. Raised = the date issued, else the day it was entered. */
@Injectable()
export class ReportIssuesAdapter implements ReportIssues {
  constructor(
    @Inject(ProjectIssues) private readonly issues: ProjectIssues,
    @Inject(BUSINESS_DAY) private readonly day: BusinessDay,
  ) {}

  async ofProject(projectId: string): Promise<readonly MonthReportIssue[]> {
    const found = await this.issues.namingProject(projectId);
    return found.map((i) => ({
      id: i.id,
      type: i.type,
      title: i.title,
      category: i.category,
      raisedOn: i.issuedAt ?? this.day.of(i.createdAt),
      closedOn: i.closedAt === null ? null : this.day.of(i.closedAt),
      resolution: i.resolution,
      actionsTaken: i.actionsTaken,
    }));
  }
}

/** Rows waiting for a review decision, through the public API of `importing`. */
@Injectable()
export class ImportStateAdapter implements ImportState {
  constructor(@Inject(ProjectImportOverview) private readonly overview: ProjectImportOverview) {}

  async rowsToReview(projectId: string): Promise<number> {
    return (await this.overview.overviewOf([projectId])).get(projectId)?.rowsToReview ?? 0;
  }
}
