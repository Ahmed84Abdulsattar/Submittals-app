import { LOG_TYPES, type LogType } from '@innovo/domain';
import { MAX_IMPORT_BYTES } from '@innovo/importer';
import { Logger } from '@nestjs/common';
import type { ChangeSet, RemoteFile, SourceFilesPort } from '../../application/ports';
import { GraphRequestError, WatchedFolderNotFoundError } from '../../domain/errors';
import { parseSourceRef } from '../../domain/source-ref';
import { assertGraphUrl, GRAPH_ROOT, type GraphHttp } from './graph-http';

export interface WatchedFolders {
  readonly siteUrl: string;
  /** One folder per log type; the As Built folder is optional (D41: deployments without one keep working). */
  readonly folders: { readonly SD: string; readonly MS: string; readonly AB?: string | undefined };
}

interface DriveItem {
  id: string;
  name?: string;
  eTag?: string;
  lastModifiedDateTime?: string;
  size?: number;
  file?: object;
  deleted?: object;
  parentReference?: { id?: string };
}

interface Page {
  value?: DriveItem[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}

interface Layout {
  readonly driveId: string;
  /** Folder item id to the watched folder it is. */
  readonly folders: ReadonlyMap<string, { readonly logType: LogType; readonly path: string }>;
}

const SELECT = '$select=id,name,eTag,lastModifiedDateTime,size,file,deleted,parentReference';
const MAX_PAGES = 500;

/** Graph forgets a delta link after a while, or asks to start again: 410, or a `resync...` code. */
const isExpiredLink = (error: unknown): boolean =>
  error instanceof GraphRequestError && (error.status === 410 || /^resync/i.test(error.graphCode ?? ''));

/** A library path ("Logs/Shop Drawings") as URL segments for `root:/<path>`. */
export const encodePath = (path: string): string =>
  path
    .split('/')
    .filter((part) => part !== '')
    .map(encodeURIComponent)
    .join('/');

/**
 * The Microsoft Graph adapter of `SourceFilesPort` (ADR-0008 point 2): watches the log folders (SD, MS and, when set, AB) of the site's document
 * library with the drive's delta query. SharePoint only supports delta on the drive root, and its answers carry no
 * folder path, so items are matched to a watched folder by their parent folder id (files directly inside it).
 * The first poll lists the folders, taking the delta link first so nothing saved in between is missed. So does a poll whose
 * link Graph no longer accepts.
 */
export class GraphSourceFilesAdapter implements SourceFilesPort {
  private readonly logger = new Logger('SharePointPoll');
  private layout: Promise<Layout> | null = null;

  constructor(
    private readonly config: WatchedFolders,
    private readonly http: GraphHttp,
  ) {}

  async pollChanges(token: string | null): Promise<ChangeSet> {
    const link = token === null ? null : assertGraphUrl(token);
    const layout = await this.resolveLayout();
    if (link === null) return this.firstPoll(layout);
    try {
      return await this.deltaPoll(layout, link);
    } catch (error) {
      if (!isExpiredLink(error)) throw error;
      // Asking with this link again would fail for ever; the listing brings a new one.
      this.logger.warn('The stored SharePoint change link has expired; the folders are listed again');
      return this.firstPoll(layout);
    }
  }

  async download(ref: string): Promise<Uint8Array> {
    const parsed = parseSourceRef(ref);
    if (parsed.kind !== 'sharepoint') throw new GraphRequestError(0, 'not a SharePoint reference');
    const { driveId } = await this.resolveLayout();
    return this.http.bytes(`${GRAPH_ROOT}/drives/${driveId}/items/${encodeURIComponent(parsed.itemId)}/content`, MAX_IMPORT_BYTES);
  }

  async describe(ref: string): Promise<RemoteFile | null> {
    const parsed = parseSourceRef(ref);
    if (parsed.kind !== 'sharepoint') return null;
    const layout = await this.resolveLayout();
    try {
      const item = await this.http.json<DriveItem>(
        `${GRAPH_ROOT}/drives/${layout.driveId}/items/${encodeURIComponent(parsed.itemId)}?${SELECT}`,
      );
      return toRemoteFiles(layout, [item])[0] ?? null;
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 404) return null;
      throw error;
    }
  }

  private resolveLayout(): Promise<Layout> {
    this.layout ??= this.loadLayout().catch((error: unknown) => {
      this.layout = null;
      throw error;
    });
    return this.layout;
  }

  private async loadLayout(): Promise<Layout> {
    const site = new URL(this.config.siteUrl);
    const sitePath = site.pathname.replace(/\/+$/, '');
    const siteRef = sitePath === '' ? site.hostname : `${site.hostname}:${sitePath}`;
    const { id: siteId } = await this.http.json<{ id: string }>(`${GRAPH_ROOT}/sites/${siteRef}`);
    const { id: driveId } = await this.http.json<{ id: string }>(`${GRAPH_ROOT}/sites/${siteId}/drive`);
    const folders = new Map<string, { logType: LogType; path: string }>();
    for (const logType of LOG_TYPES) {
      const path = this.config.folders[logType];
      if (path === undefined || path === '') continue;
      folders.set(await this.folderId(driveId, path), { logType, path });
    }
    return { driveId, folders };
  }

  private async folderId(driveId: string, path: string): Promise<string> {
    try {
      const item = await this.http.json<DriveItem>(`${GRAPH_ROOT}/drives/${driveId}/root:/${encodePath(path)}`);
      return item.id;
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 404) throw new WatchedFolderNotFoundError(path);
      throw error;
    }
  }

  private async firstPoll(layout: Layout): Promise<ChangeSet> {
    const { nextToken } = await this.walk(layout, `${GRAPH_ROOT}/drives/${layout.driveId}/root/delta?token=latest`);
    const items: DriveItem[] = [];
    for (const folderId of layout.folders.keys()) {
      const url = `${GRAPH_ROOT}/drives/${layout.driveId}/items/${folderId}/children?${SELECT}`;
      items.push(...(await this.collect(url)).items);
    }
    // Every watched folder was read to its last page (`collect` throws otherwise): a complete listing.
    return { files: toRemoteFiles(layout, items), goneItemIds: [], nextToken, complete: true };
  }

  private async deltaPoll(layout: Layout, link: string): Promise<ChangeSet> {
    const { items, nextToken } = await this.walk(layout, link);
    const files = toRemoteFiles(layout, items);
    return { files, goneItemIds: goneOf(items, files), nextToken };
  }

  private async walk(layout: Layout, start: string): Promise<{ items: DriveItem[]; nextToken: string }> {
    const { items, deltaLink } = await this.collect(start);
    if (deltaLink === null) throw new GraphRequestError(0, `delta of drive ${layout.driveId} gave no delta link`);
    return { items, nextToken: deltaLink };
  }

  private async collect(start: string): Promise<{ items: DriveItem[]; deltaLink: string | null }> {
    const items: DriveItem[] = [];
    let url: string | undefined = start;
    for (let pages = 0; url !== undefined; pages += 1) {
      if (pages >= MAX_PAGES) throw new GraphRequestError(0, 'too many delta pages');
      const page: Page = await this.http.json<Page>(url);
      items.push(...(page.value ?? []));
      if (page['@odata.deltaLink'] !== undefined) return { items, deltaLink: page['@odata.deltaLink'] };
      url = page['@odata.nextLink'];
    }
    return { items, deltaLink: null };
  }
}

/** The changed files that are no log in a watched folder (any more); a changed folder is no file. */
function goneOf(items: readonly DriveItem[], logs: readonly RemoteFile[]): string[] {
  const kept = new Set(logs.map((f) => f.itemId));
  const files = items.filter((i) => i.deleted !== undefined || i.file !== undefined);
  return [...new Set(files.map((i) => i.id))].filter((id) => !kept.has(id));
}

/** Direct children of a watched folder that are `.xlsx` workbooks (Office lock files `~$...` excluded); newest wins. */
function toRemoteFiles(layout: Layout, items: readonly DriveItem[]): RemoteFile[] {
  const byId = new Map<string, RemoteFile>();
  for (const item of items) {
    const folder = layout.folders.get(item.parentReference?.id ?? '');
    const name = item.name ?? '';
    const isWorkbook = item.file !== undefined && /\.xlsx$/i.test(name) && !name.startsWith('~$');
    if (folder === undefined || !isWorkbook || item.deleted !== undefined) continue;
    byId.set(item.id, {
      itemId: item.id,
      name,
      logType: folder.logType,
      eTag: item.eTag ?? '',
      lastModifiedAt: new Date(item.lastModifiedDateTime ?? 0).toISOString(),
      sizeBytes: item.size ?? null,
      folderPath: folder.path,
    });
  }
  return [...byId.values()];
}
