import { Inject, Injectable } from '@nestjs/common';
import { compareWithDashboard, excelAgeOf, type DashboardFigures } from '@innovo/domain';
import type { DashboardCheck, ExcelAge, Project, SourceFileRef } from '@innovo/contracts';
import { ProjectMemberships } from '../../identity';
import { CLOCK, isoDateIn, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { lastUpdateOf } from '../domain';
import {
  PROJECT_FIGURES,
  PROJECT_FILES_READER,
  REFERENCE_READER,
  type ProjectFigures,
  type ProjectFilesReader,
  type ProjectHeader,
  type ReferenceReader,
} from './ports';
import { PROJECT_IMAGE_REPOSITORY, type ProjectImageRepository } from './project-image-ports';
import { toProjectImage } from './project-image-presenter';

/** The Dashboard sheet of a log against the app's figures for the same file (ADR-0027). */
function checkOf(figures: DashboardFigures | null): DashboardCheck | null {
  if (figures === null) return null;
  const { result, figures: compared } = compareWithDashboard(figures);
  return { result, figures: compared.map((f) => ({ ...f })) };
}

/** Builds the `Project` contract of one project. */
@Injectable()
export class ProjectAssembler {
  constructor(
    @Inject(PROJECT_FILES_READER) private readonly files: ProjectFilesReader,
    @Inject(REFERENCE_READER) private readonly reference: ReferenceReader,
    @Inject(ProjectMemberships) private readonly memberships: ProjectMemberships,
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
    @Inject(PROJECT_FIGURES) private readonly figures: ProjectFigures,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async build(header: ProjectHeader): Promise<Project> {
    const [{ sourceFiles, dashboards }, statusCodes, memberIds, image, oldFormat] = await Promise.all([
      this.files.filesOf(header.id),
      this.reference.statusCodesOf(header.id),
      this.memberships.memberIdsOfProject(header.id),
      this.images.find(header.id),
      this.figures.oldFormatImportedAt([header.id]),
    ]);
    const { rejectionTarget, excelAgeWarningDays } = header;
    const age = (file: SourceFileRef | null) => this.ageOf(file, excelAgeWarningDays);
    return {
      id: header.id,
      code: header.code,
      name: header.name,
      client: header.client,
      consultant: header.consultant,
      mainContractor: header.mainContractor,
      reviewDaysRev0: header.reviewDaysRev0,
      reviewDaysResubmission: header.reviewDaysResubmission,
      status: header.status,
      sourceFiles,
      excelAge: { SD: age(sourceFiles.SD), MS: age(sourceFiles.MS), AB: age(sourceFiles.AB) },
      dashboardCheck: { SD: checkOf(dashboards.SD), MS: checkOf(dashboards.MS), AB: checkOf(dashboards.AB) },
      lastSyncedAt: lastUpdateOf(header.lastSyncedAt, oldFormat.get(header.id)),
      memberIds,
      settings: { statusCodes, rejectionTarget, excelAgeWarningDays },
      image: image === null ? null : toProjectImage(image),
    };
  }

  /** Whole days in the business time zone, as every other date of the app. */
  private ageOf(file: SourceFileRef | null, warnAfterDays: number): ExcelAge | null {
    if (file === null) return null;
    const savedOn = isoDateIn(new Date(file.lastModified), this.config.businessTimeZone);
    return excelAgeOf(savedOn, this.clock.today(), warnAfterDays);
  }
}
