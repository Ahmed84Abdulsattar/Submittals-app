import type { LogType } from '@innovo/contracts';
import { HttpTransport } from '../http-transport';

export const enc = encodeURIComponent;

export const projectPath = (projectId: string): string => `/projects/${enc(projectId)}`;
export const submittalPath = (projectId: string, submittalId: string): string =>
  `${projectPath(projectId)}/submittals/${enc(submittalId)}`;
export const snapshotPath = (projectId: string, month: string): string =>
  `${projectPath(projectId)}/snapshots/${enc(month)}`;

/** `?logType=` when given; without it the server answers for Shop Drawings. */
export const logTypeParams = (logType: LogType | undefined): URLSearchParams | undefined =>
  logType === undefined ? undefined : new URLSearchParams({ logType });

/** Common root of the HTTP client classes: they share one transport. */
export abstract class HttpBase {
  protected readonly transport: HttpTransport;

  protected constructor(
    baseUrl: string,
    headers: Readonly<Record<string, string>>,
    fetcher?: typeof fetch,
  ) {
    this.transport = new HttpTransport(baseUrl, headers, fetcher);
  }
}
