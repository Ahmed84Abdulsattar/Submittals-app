import { exportPeriodLabel, submittalExportFileName, type Submittal, type SubmittalExportQuery, type SubmittalFilters } from '@innovo/contracts';
import { writeWorkbook, type MetaLine, type SheetSpec } from '@innovo/importer';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { APP_CONFIG, type AppConfig } from '../../../platform/config';
import { registerQueryOf } from '../domain/register-query';
import { ExportAudit } from './export-audit';
import { criteriaOf, sortOf } from './criteria';
import { exportMeta, filtersText, periodText, registerTitle } from './export-meta';
import { periodDays } from './export-period';
import { LOG_FILE_READER, type LogFileReader } from './log-file.port';
import { REGISTER_INDEX_READER, type RegisterIndexReader } from './register-index.port';
import { RegisterPages, type RegisterProjects } from './register-pages';
import { registerSheets } from './register-sheets';

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface RegisterExport {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  /** Not yet cleaned for a header: the controller makes it safe. */
  readonly fileName: string;
}

/** Rows presented per step of an export: the views of one chunk are dropped before the next is read. */
export const EXPORT_CHUNK = 500;

export type SheetRows = SheetSpec & { rows: SheetSpec['rows'][number][]; correctedRows: boolean[] };

/**
 * Appends the sheets of one chunk to the sheets so far (same name, header and columns), the "corrected in app" flags with
 * their rows; a chunk without rows adds nothing.
 */
export function appendSheets(into: Map<string, SheetRows>, sheets: readonly SheetSpec[]): void {
  for (const sheet of sheets) {
    if (sheet.rows.length === 0) continue;
    const flags = sheet.correctedRows ?? sheet.rows.map(() => false);
    const before = into.get(sheet.name);
    if (before === undefined) into.set(sheet.name, { ...sheet, rows: [...sheet.rows], correctedRows: [...flags] });
    else
      sheet.rows.forEach((row, i) => {
        before.rows.push(row);
        before.correctedRows.push(flags[i] ?? false);
      });
  }
}

/**
 * The sheets of a register export (ADR-0029 section 6): the matching ids in order from the register index, the rows
 * presented a chunk at a time and turned into sheets by `toSheets`; with no rows, `toSheets([])` (the empty sheet).
 */
async function exportSheets(
  pages: RegisterPages,
  index: RegisterIndexReader,
  projects: RegisterProjects,
  filters: SubmittalFilters,
  toSheets: (rows: readonly Submittal[]) => SheetSpec[],
): Promise<SheetSpec[]> {
  const scope = { projectIds: projects.ids, logType: filters.logType };
  const ids = await index.allIds(scope, registerQueryOf(criteriaOf(filters), sortOf(filters)));
  const sheets = new Map<string, SheetRows>();
  for (let at = 0; at < ids.length; at += EXPORT_CHUNK) {
    const rows = await pages.present(ids.slice(at, at + EXPORT_CHUNK), projects);
    appendSheets(sheets, toSheets(rows.map((r) => r.submittal)));
  }
  return sheets.size > 0 ? [...sheets.values()] : toSheets([]);
}

/**
 * GET /projects/{id}/exports/submittals: one project's register with the same filters and sort as the list, as .xlsx,
 * for the whole project or whole months (ADR-0031: exports are per project; the months become the days of the
 * register's date rule). Named `<code>-<log>-<period>.xlsx`. Every export is audited.
 */
@Injectable()
export class ExportRegister {
  constructor(
    @Inject(RegisterPages) private readonly pages: RegisterPages,
    @Inject(REGISTER_INDEX_READER) private readonly index: RegisterIndexReader,
    @Inject(LOG_FILE_READER) private readonly files: LogFileReader,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'businessTimeZone'>,
    @Inject(ExportAudit) private readonly exports: ExportAudit,
  ) {}

  async execute(projectId: string, query: SubmittalExportQuery): Promise<RegisterExport> {
    const { fromMonth, toMonth, ...rest } = query;
    const filters: SubmittalFilters = { ...rest, ...periodDays({ fromMonth, toMonth }) };
    const projects = await this.pages.ready([projectId], filters.logType);
    const sheets = await exportSheets(this.pages, this.index, projects, filters, registerSheets);
    const project = projects.byId.get(projectId) ?? { code: '', name: '' };
    const [lastSavedAt, now] = [await this.files.lastSavedAt(projectId, query.logType), this.clock.now()];
    const heading = { title: registerTitle(project.code, query.logType), meta: registerMeta(project, query, now, lastSavedAt) };
    const fileName = submittalExportFileName(project.code, query.logType, { fromMonth, toMonth });
    const bytes = await writeWorkbook(sheets.map((sheet) => ({ ...sheet, ...heading, quoteFormulaText: true })), { createdAt: now, timeZone: this.config.businessTimeZone });
    const period = exportPeriodLabel({ fromMonth, toMonth });
    await this.exports.record({ kind: 'register', format: 'xlsx', projectId, logType: query.logType, period, fileName });
    return { bytes, contentType: XLSX_CONTENT_TYPE, fileName };
  }

  /** The sheets of the workbook (the equivalence suite compares them). */
  async sheets(projectId: string, filters: SubmittalFilters): Promise<SheetSpec[]> {
    const projects = await this.pages.ready([projectId], filters.logType);
    return exportSheets(this.pages, this.index, projects, filters, registerSheets);
  }
}

/** The lines under the register's title: project, log, period, filters, export and Excel times. */
function registerMeta(
  project: { readonly code: string; readonly name: string },
  query: SubmittalExportQuery,
  exportedAt: Date,
  lastSavedAt: Date | null,
): MetaLine[] {
  return exportMeta({ project, logType: query.logType, period: periodText(query), filters: filtersText(query), exportedAt, lastSavedAt });
}
