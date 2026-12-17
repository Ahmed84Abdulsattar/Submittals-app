import type { CorrectionFilters, CorrectionPage, PortfolioCorrectionFilters, PortfolioCorrectionQuery } from '@innovo/contracts';
import { correctionsSheet, writeWorkbook } from '@innovo/importer';
import { Inject, Injectable } from '@nestjs/common';
import { SubmittalNotFoundError } from '../domain/errors';
import { XLSX_CONTENT_TYPE, type RegisterExport } from './export-register';
import { pageOf, pageWindow } from './paging';
import {
  CORRECTION_REPOSITORY,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  type CorrectionFilter,
  type CorrectionRepository,
  type ProjectSettingsReader,
  type RowRepository,
} from './ports';
import { presentCorrection } from './present-correction';

/** The row audit trail shows everything, so one page holds them all (a row has few corrections). */
const ROW_TRAIL_PAGE_SIZE = 200;

const filterOf = ({ status, logType, field }: CorrectionFilters): CorrectionFilter => ({ status, logType, field });

/**
 * GET .../corrections (audit trail; `?status=CONFLICT` is the Technical Manager's review list), newest first: one
 * project's, or the projects the caller may see (`among` is then the visible set and `projectIds` narrows it).
 */
@Injectable()
export class ListCorrections {
  constructor(@Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository) {}

  async execute(among: readonly string[], query: PortfolioCorrectionQuery): Promise<CorrectionPage> {
    const window = pageWindow(query);
    const { items, total } = await this.corrections.list(narrowed(among, query.projectIds), filterOf(query), window);
    return pageOf(items.map(presentCorrection), total, window);
  }
}

/** The .xlsx of the same lists: every match, one sheet, the project code first. */
@Injectable()
export class ExportCorrections {
  constructor(
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
  ) {}

  async execute(among: readonly string[], filters: PortfolioCorrectionFilters): Promise<RegisterExport> {
    const ids = narrowed(among, filters.projectIds);
    const [{ items }, projects] = await Promise.all([this.corrections.list(ids, filterOf(filters)), this.projects.getMany(ids)]);
    const codes = new Map(projects.map((p) => [p.id, p.code] as const));
    const sheet = correctionsSheet(items.map(presentCorrection), (id) => codes.get(id) ?? '');
    return { bytes: writeWorkbook([sheet]), contentType: XLSX_CONTENT_TYPE, fileName: 'corrections.xlsx' };
  }
}

/** The wanted projects among those the caller may see; an unknown or hidden id is ignored, as in every portfolio list. */
function narrowed(visible: readonly string[], wanted: readonly string[] = []): string[] {
  return visible.filter((id) => wanted.length === 0 || wanted.includes(id));
}

/** GET .../submittals/{id}/corrections: the row's audit trail, newest first, resolved ones included. */
@Injectable()
export class ListRowCorrections {
  constructor(
    @Inject(ROW_REPOSITORY) private readonly rows: RowRepository,
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
  ) {}

  async execute(projectId: string, submittalId: string): Promise<CorrectionPage> {
    if ((await this.rows.findById(projectId, submittalId)) === null)
      throw new SubmittalNotFoundError(submittalId);
    const window = pageWindow({ pageSize: ROW_TRAIL_PAGE_SIZE });
    const { items, total } = await this.corrections.list([projectId], { submittalId }, window);
    return pageOf(items.map(presentCorrection), total, window);
  }
}
