import type { MonthReport, MonthReportLog, MonthReportText } from '@innovo/contracts';
import {
  EMPTY_REPORT_TEXT,
  MonthNotEndedError,
  assertReportTextChange,
  draftTiles,
  hasReportText,
  monthOf,
  type IsoMonth,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/persistence';
import { MonthReportNotFrozenError } from '../domain/errors';
import { changeSincePreviousMonth } from './month-change';
import type { ProjectInput } from './kpi-summary';
import { loadProjectInput, requireProject } from './load-project';
import { MonthReportFreezer } from './month-report-freezer';
import {
  MONTH_REPORT_STORE,
  type MonthReportStore,
  type ReportLog,
  type StoredReportVersion,
} from './month-report.ports';
import { reportLogsOf } from './months';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  USER_DIRECTORY,
  type ProjectDirectory,
  type SnapshotStore,
  type SourceFileDirectory,
  type SubmittalReader,
  type UserDirectory,
} from './ports';
import { personOf } from './snapshot-view';

export interface GetMonthReportInput {
  readonly projectId: string;
  readonly month: IsoMonth;
  /** `snapshot:close`: only admins see a draft. */
  readonly canClose: boolean;
}

interface ReportState {
  readonly input: ProjectInput;
  readonly logs: ReportLog[];
  readonly versions: readonly StoredReportVersion[];
  readonly frozen: boolean;
}

/** GET /projects/{id}/month-reports/{month}: the draft (live issues and checklist) or the newest frozen report. */
@Injectable()
export class GetMonthReport {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SUBMITTAL_READER) private readonly submittals: SubmittalReader,
    @Inject(SOURCE_FILE_DIRECTORY) private readonly files: SourceFileDirectory,
    @Inject(SNAPSHOT_STORE) private readonly snapshots: SnapshotStore,
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(MonthReportFreezer) private readonly freezer: MonthReportFreezer,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute({ projectId, month, canClose }: GetMonthReportInput): Promise<MonthReport> {
    const state = await this.stateOf(projectId, month);
    const { code, name } = state.input.project;
    const logs = await this.withFigures(state, month);
    const head = { project: { id: projectId, code, name }, month, logs };
    const newest = state.versions[0];
    // A log that got data for the month later reopens the draft for admins; everyone else keeps the newest report.
    if ((state.frozen || !canClose) && newest !== undefined) {
      const { text, issues, checklist } = newest;
      const versions = await this.present(state.versions);
      return { ...head, state: 'FROZEN', text, issues: [...issues], checklist: [...checklist], autoFreezeOn: null, versions };
    }
    // Closed before written reports existed: nothing was written, and nothing is made up.
    if (state.frozen)
      return { ...head, state: 'FROZEN', text: { ...EMPTY_REPORT_TEXT }, issues: [], checklist: [], autoFreezeOn: null, versions: [] };
    if (!canClose) throw new MonthReportNotFrozenError(month);
    const draft = await this.reports.draft(projectId, month);
    const contents = await this.freezer.contentsOf(state.input, state.logs, month, draft?.text ?? { ...EMPTY_REPORT_TEXT });
    const versions = await this.present(state.versions);
    const autoFreezeOn = newest === undefined ? (draft?.autoFreezeOn ?? null) : null;
    return { ...head, ...contents, state: 'DRAFT', autoFreezeOn, versions };
  }

  /** Frozen once every log with data for the month is closed (or it has a version and no log is left). */
  async stateOf(projectId: string, month: IsoMonth): Promise<ReportState> {
    const project = await requireProject(this.projects, projectId);
    const [input, stored, versions] = await Promise.all([
      loadProjectInput(this.submittals, this.files, project),
      this.snapshots.versions(projectId, { month }),
      this.reports.versions(projectId, month),
    ]);
    const logs = reportLogsOf(input, stored, this.clock.today(), month);
    const frozen = logs.every((l) => l.closedVersion !== null) && (logs.length > 0 || versions.length > 0);
    return { input, logs, versions, frozen };
  }

  /** An open log shows what confirming would freeze; a closed one has its figures in the snapshot. */
  private withFigures({ input, logs }: ReportState, month: IsoMonth): Promise<MonthReportLog[]> {
    const { rows, corrections } = input.data;
    const common = { rows, corrections, settings: input.project.settings, month, today: this.clock.today() };
    const projectId = input.project.id;
    return Promise.all(
      logs.map(async ({ logType, closedVersion }) => {
        const tiles = closedVersion === null ? draftTiles({ ...common, logType }) : null;
        const change = await changeSincePreviousMonth(this.snapshots, { projectId, logType, month, tiles });
        return { logType, closedVersion, tiles, change };
      }),
    );
  }

  private async present(versions: readonly StoredReportVersion[]): Promise<MonthReport['versions']> {
    const ids = versions.map((v) => v.frozenById).filter((id): id is string => id !== null);
    const names = await this.users.names([...new Set(ids)]);
    return versions.map(({ version, trigger, reason, frozenAt, frozenById }) => ({
      version,
      trigger,
      reason,
      frozenAt,
      frozenBy: personOf(names, frozenById),
    }));
  }
}

export interface SaveMonthReportInput {
  readonly projectId: string;
  readonly month: IsoMonth;
  readonly text: MonthReportText;
  readonly reason: string | null;
  readonly savedById: string;
}

/**
 * PUT /projects/{id}/month-reports/{month} (admin). Draft: the text is saved. Frozen: a new version with the new text
 * and the reason; the figures, issues and checklist stay as they were frozen and every earlier version is kept.
 */
@Injectable()
export class SaveMonthReport {
  constructor(
    @Inject(MONTH_REPORT_STORE) private readonly reports: MonthReportStore,
    @Inject(GetMonthReport) private readonly report: GetMonthReport,
    @Inject(MonthReportFreezer) private readonly freezer: MonthReportFreezer,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: SaveMonthReportInput): Promise<MonthReport> {
    const { projectId, month, text, savedById } = input;
    if (month > monthOf(this.clock.today())) throw new MonthNotEndedError(month);
    const state = await this.report.stateOf(projectId, month);
    assertReportTextChange(state.frozen, input.reason);
    await this.unitOfWork.run(async () => {
      // Frozen meanwhile by another admin or the job: this text would miss the report, so it needs a reason after all.
      const versions = await this.reports.versions(projectId, month);
      if (!state.frozen) assertReportTextChange(versions.length > state.versions.length, input.reason);
      if (state.frozen) await this.addTextVersion(input, state);
      await this.reports.saveText(projectId, month, text, savedById);
    });
    return this.report.execute({ projectId, month, canClose: true });
  }

  private async addTextVersion({ projectId, month, text, reason, savedById }: SaveMonthReportInput, state: ReportState): Promise<void> {
    const last = state.versions[0] ?? (await this.freezer.contentsOf(state.input, state.logs, month, text));
    const written = hasReportText(text);
    await this.reports.addVersion(projectId, month, {
      version: (state.versions[0]?.version ?? 0) + 1,
      trigger: 'RECLOSE',
      reason: reason?.trim() ?? null,
      text,
      issues: last.issues,
      checklist: last.checklist.map((c) => (c.id === 'REPORT_WRITTEN' ? { ...c, ok: written } : c)),
      frozenAt: this.clock.now().toISOString(),
      frozenById: savedById,
    });
  }
}
