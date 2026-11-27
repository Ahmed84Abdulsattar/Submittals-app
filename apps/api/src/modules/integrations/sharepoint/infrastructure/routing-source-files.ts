import type { ChangeSet, RemoteFile, SourceFilesPort, UploadFileStore } from '../application/ports';
import { SharePointDisabledError, SourceFileUnavailableError } from '../domain/errors';
import { parseSourceRef } from '../domain/source-ref';

/**
 * The `SourceFilesPort` the rest of the app sees: SharePoint references go to the Graph adapter (when enabled), upload
 * references to the upload store. Polling is SharePoint only; with it off the answer is "no changes".
 */
export class RoutingSourceFiles implements SourceFilesPort {
  constructor(
    private readonly graph: SourceFilesPort | null,
    private readonly uploads: UploadFileStore,
  ) {}

  pollChanges(token: string | null): Promise<ChangeSet> {
    if (this.graph === null) return Promise.resolve({ files: [], deletedItemIds: [], nextToken: token ?? '' });
    return this.graph.pollChanges(token);
  }

  async describe(ref: string): Promise<RemoteFile | null> {
    const parsed = parseSourceRef(ref);
    if (parsed.kind !== 'sharepoint') return null;
    if (this.graph === null) throw new SharePointDisabledError();
    return this.graph.describe(ref);
  }

  async download(ref: string): Promise<Uint8Array> {
    const parsed = parseSourceRef(ref);
    if (parsed.kind === 'sharepoint') {
      if (this.graph === null) throw new SharePointDisabledError();
      return this.graph.download(ref);
    }
    const bytes = await this.uploads.get(parsed.key);
    if (bytes === null) throw new SourceFileUnavailableError(ref);
    return bytes;
  }
}
