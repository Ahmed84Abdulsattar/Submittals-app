import { Inject, Injectable, Optional } from '@nestjs/common';
import { LOG_TYPES, type LogType } from '@innovo/domain';
import { explainFailure, type CheckStep, type CheckStepName } from '../domain/connection-check';

/** What the check reads from Microsoft (implemented by the Graph adapter with the configured credentials). */
export interface SharePointProbe {
  readonly auth: 'delegated' | 'app';
  readonly siteUrl: string;
  /** Configured folder per log type; a log type without one is absent. */
  readonly folders: Readonly<Partial<Record<LogType, string>>>;
  /** Obtains an access token (client credentials in app mode, the stored sign-in in delegated mode). */
  token(): Promise<void>;
  site(): Promise<{ readonly id: string; readonly name: string | null }>;
  library(siteId: string): Promise<{ readonly id: string; readonly name: string | null }>;
  folder(libraryId: string, path: string): Promise<{ readonly files: number; readonly workbooks: number }>;
}
export const SHAREPOINT_PROBE = Symbol('SHAREPOINT_PROBE');

export interface SharePointCheckReport {
  readonly ok: boolean;
  /** Null when SharePoint sync is switched off. */
  readonly auth: 'delegated' | 'app' | null;
  readonly steps: readonly CheckStep[];
}

const FOLDER_VARIABLE: Readonly<Record<LogType, string>> = {
  SD: 'SHAREPOINT_SD_FOLDER',
  MS: 'SHAREPOINT_MS_FOLDER',
  AB: 'SHAREPOINT_AB_FOLDER',
};

type Described = Omit<CheckStep, 'step' | 'status'>;

/**
 * Runs steps in order. After a failed token / site / library step the rest are reported as skipped; the folders are
 * independent of each other (one missing folder does not hide the others).
 */
class StepRunner {
  readonly steps: CheckStep[] = [];
  private failed = false;

  async run<T>(step: CheckStepName, work: () => Promise<T>, describe: (value: T) => Described, logType?: LogType): Promise<T | null> {
    const base = { step, ...(logType === undefined ? {} : { logType }) };
    if (this.failed) {
      this.steps.push({ ...base, status: 'skipped', detail: 'Not checked: an earlier step failed.' });
      return null;
    }
    try {
      const value = await work();
      this.steps.push({ ...base, status: 'ok', ...describe(value) });
      return value;
    } catch (error) {
      if (step !== 'folder') this.failed = true;
      this.steps.push({ ...base, status: 'failed', detail: explainFailure(step, error) });
      return null;
    }
  }

  fail(step: CheckStep): void {
    this.steps.push(this.failed ? { ...step, status: 'skipped', detail: 'Not checked: an earlier step failed.' } : step);
  }
}

/**
 * Go-live check of the SharePoint connection (D58): token -> site -> document library -> each of the three watched
 * folders (SD, MS, As Built) with its file counts. Read-only (nothing is synced or stored); each failure says what to fix.
 * Used by `POST /api/integrations/sharepoint/check` and by the `sharepoint:check` command.
 */
@Injectable()
export class CheckSharePointConnection {
  constructor(@Optional() @Inject(SHAREPOINT_PROBE) private readonly probe: SharePointProbe | null = null) {}

  async execute(): Promise<SharePointCheckReport> {
    const probe = this.probe;
    if (probe === null) {
      const detail = 'SharePoint sync is switched off on this server (SHAREPOINT_ENABLED=false).';
      return { ok: false, auth: null, steps: [{ step: 'token', status: 'failed', detail }] };
    }
    const runner = new StepRunner();
    await runner.run('token', () => probe.token(), () => ({ detail: `Signed in to Microsoft (${probe.auth} mode).` }));
    const site = await runner.run('site', () => probe.site(), (s) => ({ detail: `Site found: ${s.name ?? probe.siteUrl}.` }));
    const library = await runner.run(
      'library',
      () => probe.library(site?.id ?? ''),
      (l) => ({ detail: `Document library: ${l.name ?? 'default'}.` }),
    );
    for (const logType of LOG_TYPES) await this.checkFolder(runner, probe, logType, library?.id ?? '');
    return { ok: runner.steps.every((s) => s.status === 'ok'), auth: probe.auth, steps: runner.steps };
  }

  private async checkFolder(runner: StepRunner, probe: SharePointProbe, logType: LogType, libraryId: string): Promise<void> {
    const path = probe.folders[logType];
    if (path === undefined || path === '') {
      runner.fail({ step: 'folder', logType, status: 'failed', detail: `No folder configured (${FOLDER_VARIABLE[logType]}).` });
      return;
    }
    await runner.run(
      'folder',
      () => probe.folder(libraryId, path),
      (f) => ({ detail: `"${path}": ${f.files} files, ${f.workbooks} .xlsx workbooks.`, files: f.files, workbooks: f.workbooks }),
      logType,
    );
  }
}
