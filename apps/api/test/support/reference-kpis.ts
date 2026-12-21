import type { KpiSummary, PortfolioFilters, SubcontractorDirectory, SubcontractorLogs, SubcontractorLogsQuery, SubcontractorProfile, SubcontractorQuery } from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import {
  PROJECT_DIRECTORY,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  type ProjectDirectory,
  type SourceFileDirectory,
  type SubmittalReader,
} from '../../src/modules/reporting/application/ports';
import {
  referencePortfolioKpis,
  referenceSubcontractorDirectory,
  referenceSubcontractorLogs,
  referenceSubcontractorProfile,
  type ReferenceScope,
} from '../../src/modules/reporting/application/reference-kpis.fixture';
import { CLOCK, type Clock } from '../../src/platform/clock';

/**
 * The portfolio KPIs and subcontractor pages as 1.2.0 answered them, from every row of every visible project at once
 * (ADR-0030 "Proof" 2), through the app's own reporting ports: the reference the digest path must equal. The projects
 * are chosen as the use cases choose them (ACTIVE, visible, narrowed by `projectIds`). Null: SubcontractorNotFound.
 * Run it as the same actor as the path it is compared with.
 */
export interface ReferenceKpis {
  portfolioKpis(visible: readonly string[], filters: PortfolioFilters): Promise<KpiSummary>;
  directory(visible: readonly string[], query: SubcontractorQuery): Promise<SubcontractorDirectory>;
  profile(visible: readonly string[], key: string, query: SubcontractorQuery): Promise<SubcontractorProfile | null>;
  logs(visible: readonly string[], key: string, query: SubcontractorLogsQuery): Promise<SubcontractorLogs | null>;
}

export function referenceKpis(app: INestApplication): ReferenceKpis {
  const submittals = app.get<SubmittalReader>(SUBMITTAL_READER, { strict: false });
  const files = app.get<SourceFileDirectory>(SOURCE_FILE_DIRECTORY, { strict: false });
  const directory = app.get<ProjectDirectory>(PROJECT_DIRECTORY, { strict: false });
  const clock = app.get<Clock>(CLOCK, { strict: false });
  const scopeOf = async (visible: readonly string[], projectIds: readonly string[] | undefined): Promise<ReferenceScope> => {
    const wanted = (await directory.listActive()).filter(
      (p) => visible.includes(p.id) && (projectIds === undefined || projectIds.length === 0 || projectIds.includes(p.id)),
    );
    return { submittals, files, projects: wanted, today: clock.today() };
  };
  return {
    async portfolioKpis(visible, { projectIds, ...filters }) {
      return referencePortfolioKpis(await scopeOf(visible, projectIds), filters);
    },
    async directory(visible, { projectIds, ...filters }) {
      return referenceSubcontractorDirectory(await scopeOf(visible, projectIds), filters);
    },
    async profile(visible, key, { projectIds, ...filters }) {
      return referenceSubcontractorProfile(await scopeOf(visible, projectIds), key, filters);
    },
    async logs(visible, key, { projectIds, ...filters }) {
      return referenceSubcontractorLogs(await scopeOf(visible, projectIds), key, { ...filters, logType: 'SD' });
    },
  };
}
