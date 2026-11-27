import type { PortfolioFilters, Submittal, SubmittalFilters } from '@innovo/contracts';
import { writeWorkbook } from '@innovo/importer';
import { Inject, Injectable } from '@nestjs/common';
import { registerPredicate } from '../domain/register';
import { sortViews } from '../domain/sort';
import { criteriaOf, sortOf } from './criteria';
import { selectRegister } from './register-queries';
import { presentSubmittal } from './present-submittal';
import { portfolioRegisterSheets, registerSheets } from './register-sheets';
import { RowViewLoader } from './row-view-loader';

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface RegisterExport {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  /** Not yet cleaned for a header: the controller makes it safe. */
  readonly fileName: string;
}

/** GET /projects/{id}/exports/submittals: the register with the same filters and sort as the list, as .xlsx. */
@Injectable()
export class ExportRegister {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(projectId: string, filters: SubmittalFilters): Promise<RegisterExport> {
    const { project, views } = await selectRegister(this.loader, projectId, filters);
    const revisions = await this.loader.revisionCounts(projectId);
    const rows = views.map((v) => presentSubmittal(v, project.settings, revisions));
    return {
      bytes: writeWorkbook(registerSheets(rows)),
      contentType: XLSX_CONTENT_TYPE,
      fileName: `${project.code}-register.xlsx`,
    };
  }
}

/**
 * GET /portfolio/exports/submittals: the register of ONE log type across the projects the caller may see (active
 * projects; `projectIds` narrows, unknown or hidden ids are ignored), with the filters and sort of /portfolio/submittals.
 * Each row is evaluated with its own project's settings; a leading Project column names the project.
 */
@Injectable()
export class ExportPortfolioRegister {
  constructor(@Inject(RowViewLoader) private readonly loader: RowViewLoader) {}

  async execute(visible: readonly string[], filters: PortfolioFilters): Promise<RegisterExport> {
    const wanted = filters.projectIds ?? [];
    const ids = visible.filter((id) => wanted.length === 0 || wanted.includes(id));
    const scope = { retired: filters.includeRetired === true, removed: filters.includeRemoved === true, logType: filters.logType };
    // P1: every project's settings, rows, corrections and revision keys in batched reads, not a few per project.
    const [loaded, counters] = await Promise.all([this.loader.forProjects(ids, scope), this.loader.revisionCountsOf(ids)]);
    const projects = new Map(loaded.map((l) => [l.project.id, l.project] as const));
    const predicate = registerPredicate(criteriaOf(filters));
    const views = sortViews(loaded.flatMap((l) => l.views.filter(predicate)), sortOf(filters));
    const rows = views.flatMap((v): Submittal[] => {
      const project = projects.get(v.stored.projectId);
      const revisions = counters.get(v.stored.projectId);
      return project === undefined || revisions === undefined ? [] : [presentSubmittal(v, project.settings, revisions)];
    });
    const codeOf = (projectId: string): string => projects.get(projectId)?.code ?? '';
    return {
      bytes: writeWorkbook(portfolioRegisterSheets(rows, codeOf)),
      contentType: XLSX_CONTENT_TYPE,
      fileName: `portfolio-${filters.logType}-register.xlsx`,
    };
  }
}
