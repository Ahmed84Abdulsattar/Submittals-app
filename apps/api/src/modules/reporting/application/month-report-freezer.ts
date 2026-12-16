import type { MonthCheck, MonthReportIssue, MonthReportText, SnapshotTrigger } from '@innovo/contracts';
import { EMPTY_REPORT_TEXT, issuesOfMonth, monthReadiness, type IsoMonth } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { ProjectInput } from './kpi-summary';
import {
  BUSINESS_DAY,
  IMPORT_STATE,
  MONTH_REPORT_STORE,
  REPORT_ISSUES,
  type BusinessDay,
  type ImportState,
  type MonthReportStore,
  type ReportIssues,
  type ReportLog,
  type StoredReportVersion,
} from './month-report.ports';

export interface ReportContents {
  readonly text: MonthReportText;
  readonly issues: MonthReportIssue[];
  readonly checklist: MonthCheck[];
}

export interface FreezeReportRequest {
  readonly input: ProjectInput;
  readonly logs: readonly ReportLog[];
  readonly month: IsoMonth;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  readonly frozenById: string | null;
  readonly frozenAt: string;
}

/** Puts the written report of a month together from live data, and turns it into the next frozen version. */
@Injectable()
export class MonthReportFreezer {
  constructor(
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(REPORT_ISSUES) private readonly issues: ReportIssues,
    @Inject(IMPORT_STATE) private readonly imports: ImportState,
    @Inject(BUSINESS_DAY) private readonly day: BusinessDay,
  ) {}

  async contentsOf(
    input: ProjectInput,
    logs: readonly ReportLog[],
    month: IsoMonth,
    text: MonthReportText,
  ): Promise<ReportContents> {
    const { project, data, files } = input;
    const [issues, rowsToReview] = await Promise.all([
      this.issues.ofProject(project.id),
      this.imports.rowsToReview(project.id),
    ]);
    const savedOn = (logType: string): string | null => {
      const savedAt = files.find((f) => f.logType === logType)?.lastSavedAt ?? null;
      return savedAt === null ? null : this.day.of(savedAt);
    };
    const checklist = monthReadiness({
      month,
      logs: logs.map(({ logType }) => ({ logType, savedOn: savedOn(logType) })),
      openConflicts: data.corrections.filter((c) => c.status === 'CONFLICT').length,
      rowsToReview,
      text,
    });
    return { text, issues: issuesOfMonth(issues, month), checklist: checklist.map((c) => ({ ...c })) };
  }

  /** Not saved here: the closer stores it in the transaction of the snapshots. */
  async nextVersion(req: FreezeReportRequest): Promise<StoredReportVersion> {
    const projectId = req.input.project.id;
    const [draft, versions] = await Promise.all([
      this.reports.draft(projectId, req.month),
      this.reports.versions(projectId, req.month),
    ]);
    const text = draft?.text ?? versions[0]?.text ?? { ...EMPTY_REPORT_TEXT };
    const contents = await this.contentsOf(req.input, req.logs, req.month, text);
    return {
      ...contents,
      version: (versions[0]?.version ?? 0) + 1,
      trigger: req.trigger,
      reason: req.reason,
      frozenAt: req.frozenAt,
      frozenById: req.frozenById,
    };
  }
}
