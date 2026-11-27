import type { LogType } from '@innovo/domain';
import type { SharePointProbe } from '../../application/check-connection.use-case';
import { GraphRequestError, WatchedFolderNotFoundError } from '../../domain/errors';
import { encodePath } from './graph-source-files.adapter';
import { GRAPH_ROOT, type AccessTokenProvider, type GraphHttp } from './graph-http';

interface NamedItem {
  id: string;
  name?: string;
  displayName?: string;
}

interface ChildrenPage {
  value?: { name?: string; file?: object }[];
  '@odata.nextLink'?: string;
}

const MAX_PAGES = 50;

export interface ProbeTarget {
  readonly auth: 'delegated' | 'app';
  readonly siteUrl: string;
  readonly folders: Readonly<Partial<Record<LogType, string>>>;
}

/**
 * The connection check's view of Microsoft Graph (D58), with the same token provider and HTTP client as the sync. Reads
 * only: token, site, default document library, and the direct children of each watched folder (counted, not stored).
 */
export class GraphSharePointProbe implements SharePointProbe {
  readonly auth: ProbeTarget['auth'];
  readonly siteUrl: string;
  readonly folders: ProbeTarget['folders'];

  constructor(
    target: ProbeTarget,
    private readonly tokens: AccessTokenProvider,
    private readonly http: GraphHttp,
  ) {
    this.auth = target.auth;
    this.siteUrl = target.siteUrl;
    this.folders = target.folders;
  }

  async token(): Promise<void> {
    await this.tokens.accessToken();
  }

  async site(): Promise<{ id: string; name: string | null }> {
    const site = new URL(this.siteUrl);
    const path = site.pathname.replace(/\/+$/, '');
    const ref = path === '' ? site.hostname : `${site.hostname}:${path}`;
    const item = await this.http.json<NamedItem>(`${GRAPH_ROOT}/sites/${ref}`);
    return { id: item.id, name: item.displayName ?? item.name ?? null };
  }

  async library(siteId: string): Promise<{ id: string; name: string | null }> {
    const drive = await this.http.json<NamedItem>(`${GRAPH_ROOT}/sites/${siteId}/drive`);
    return { id: drive.id, name: drive.name ?? null };
  }

  async folder(libraryId: string, path: string): Promise<{ files: number; workbooks: number }> {
    let folder: NamedItem;
    try {
      folder = await this.http.json<NamedItem>(`${GRAPH_ROOT}/drives/${libraryId}/root:/${encodePath(path)}`);
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 404) throw new WatchedFolderNotFoundError(path);
      throw error;
    }
    let url: string | undefined = `${GRAPH_ROOT}/drives/${libraryId}/items/${encodeURIComponent(folder.id)}/children?$select=name,file&$top=999`;
    let files = 0;
    let workbooks = 0;
    for (let page = 0; url !== undefined && page < MAX_PAGES; page += 1) {
      const answer: ChildrenPage = await this.http.json<ChildrenPage>(url);
      for (const child of answer.value ?? []) {
        if (child.file === undefined) continue;
        files += 1;
        const name = child.name ?? '';
        if (/\.xlsx$/i.test(name) && !name.startsWith('~$')) workbooks += 1;
      }
      url = answer['@odata.nextLink'];
    }
    return { files, workbooks };
  }
}
