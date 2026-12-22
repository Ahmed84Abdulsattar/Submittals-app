import {
  correctionExportFileName,
  exportPeriodLabel,
  type CorrectionExportQuery,
  type CorrectionPage,
  type PortfolioCorrectionQuery,
} from '@innovo/contracts';
import { CORRECTION_STATE_NAMES, columnTitleOf, correctionsSheet, writeWorkbook } from '@innovo/importer';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { SubmittalNotFoundError } from '../domain/errors';
import { ExportAudit } from './export-audit';
import { LOG_NAMES, exportMeta, periodText, type ExportedProject } from './export-meta';
import { inPeriod } from './export-period';
import { XLSX_CONTENT_TYPE, type RegisterExport } from './export-register';
import { pageOf, pageWindow } from '../../../platform/paging';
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

const filterOf = ({ status, logType, field }: Pick<CorrectionExportQuery, 'status' | 'logType' | 'field'>): CorrectionFilter => ({ status, logType, field });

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

/**
 * GET /projects/{id}/exports/corrections (ADR-0031): one project's matching corrections, every one, one sheet with the
 * project code first; the whole project or the corrections made in whole months (business time zone). Named
 * `<code>[-<log>]-corrections-<period>.xlsx`. Every export is audited.
 */
@Injectable()
export class ExportCorrections {
  constructor(
    @Inject(CORRECTION_REPOSITORY) private readonly corrections: CorrectionRepository,
    @Inject(PROJECT_SETTINGS_READER) private readonly projects: ProjectSettingsReader,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'businessTimeZone'>,
    @Inject(ExportAudit) private readonly exports: ExportAudit,
  ) {}

  async execute(projectId: string, query: CorrectionExportQuery): Promise<RegisterExport> {
    const [{ items }, projects] = await Promise.all([this.corrections.list([projectId], filterOf(query)), this.projects.getMany([projectId])]);
    const project = projects[0] ?? { code: '', name: '' };
    const made = items.map(presentCorrection).filter((c) => inPeriod(c.createdAt, query, this.config.businessTimeZone));
    const now = this.clock.now();
    const sheet = { ...correctionsSheet(made, () => project.code), ...correctionsHeading(project, query, now) };
    const fileName = correctionExportFileName(project.code, query.logType, query);
    const bytes = await writeWorkbook([{ ...sheet, quoteFormulaText: true }], { createdAt: now, timeZone: this.config.businessTimeZone });
    const period = exportPeriodLabel(query);
    await this.exports.record({ kind: 'corrections', format: 'xlsx', projectId, logType: query.logType ?? null, period, fileName });
    return { bytes, contentType: XLSX_CONTENT_TYPE, fileName };
  }
}

/** "State: Conflict; Field: Date Submitted", or "None". */
export function correctionFiltersText({ status, logType, field }: CorrectionExportQuery): string {
  const parts: string[] = [];
  if (status !== undefined && status.length > 0) parts.push(`State: ${status.map((s) => CORRECTION_STATE_NAMES[s]).join(', ')}`);
  if (field !== undefined && field !== '') parts.push(`Field: ${logType === undefined ? field : columnTitleOf(logType, field)}`);
  return parts.length === 0 ? 'None' : parts.join('; ');
}

/** "i128 · Corrections" or "i128 · Materials corrections", and the lines under it (no Excel time: these are app data). */
function correctionsHeading(project: ExportedProject, query: CorrectionExportQuery, exportedAt: Date) {
  const title = `${project.code} · ${query.logType === undefined ? 'Corrections' : `${LOG_NAMES[query.logType]} corrections`}`;
  const meta = exportMeta({ project, logType: query.logType, period: periodText(query), filters: correctionFiltersText(query), exportedAt });
  return { title, meta };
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
