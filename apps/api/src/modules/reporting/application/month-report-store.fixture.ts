import type { MonthReportText } from '@innovo/contracts';
import { EMPTY_REPORT_TEXT, MonthAlreadyClosedError, type IsoDate, type IsoMonth } from '@innovo/domain';
import type { MonthReportStore, OpenDraft, ReportDraft, StoredReportVersion } from './month-report.ports';

/** Test double of the written report store (same rules as the Prisma adapter, in memory). */
export class MemoryReportStore implements MonthReportStore {
  readonly drafts = new Map<string, ReportDraft>();
  readonly frozen = new Map<string, StoredReportVersion[]>();

  draft(projectId: string, month: IsoMonth): Promise<ReportDraft | null> {
    return Promise.resolve(this.drafts.get(`${projectId}:${month}`) ?? null);
  }

  saveText(projectId: string, month: IsoMonth, text: MonthReportText): Promise<void> {
    const key = `${projectId}:${month}`;
    this.drafts.set(key, { text, autoFreezeOn: this.drafts.get(key)?.autoFreezeOn ?? null });
    return Promise.resolve();
  }

  startDraft(projectId: string, month: IsoMonth, autoFreezeOn: IsoDate): Promise<void> {
    const key = `${projectId}:${month}`;
    const had = this.drafts.get(key);
    this.drafts.set(key, { text: had?.text ?? { ...EMPTY_REPORT_TEXT }, autoFreezeOn: had?.autoFreezeOn ?? autoFreezeOn });
    return Promise.resolve();
  }

  openDrafts(): Promise<readonly OpenDraft[]> {
    const open = [...this.drafts].flatMap(([key, { autoFreezeOn }]) => {
      const [projectId = '', month = ''] = key.split(':');
      return autoFreezeOn === null || this.frozen.has(key) ? [] : [{ projectId, month, autoFreezeOn }];
    });
    return Promise.resolve(open);
  }

  versions(projectId: string, month: IsoMonth): Promise<readonly StoredReportVersion[]> {
    return Promise.resolve([...(this.frozen.get(`${projectId}:${month}`) ?? [])].reverse());
  }

  addVersion(projectId: string, month: IsoMonth, version: StoredReportVersion): Promise<void> {
    const key = `${projectId}:${month}`;
    const had = this.frozen.get(key) ?? [];
    if (had.some((v) => v.version === version.version)) return Promise.reject(new MonthAlreadyClosedError(month));
    this.frozen.set(key, [...had, version]);
    return Promise.resolve();
  }
}
