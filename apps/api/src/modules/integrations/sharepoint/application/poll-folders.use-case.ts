import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../../platform/clock';
import { EVENT_BUS, type EventBus } from '../../../../platform/events';
import { SourceFileChanged, SourceFilesGone } from './events';
import { DELTA_STATE_KEY, INTEGRATION_STATE, LAST_LISTING_STATE_KEY, LAST_POLL_STATE_KEY, SOURCE_FILES } from './ports';
import type { IntegrationStateStore, RemoteFile, SourceFilesPort } from './ports';
import { sharepointRef } from '../domain/source-ref';

export interface PollResult {
  readonly changed: number;
  readonly gone: number;
}

/** Ids announced at once: a library-wide change must not make one huge message. */
const GONE_CHUNK = 500;
const LISTING_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * One poll of the watched folders: ask the port for the changes since the stored delta link, announce each changed file
 * (`SourceFileChanged`) and the files that left (`SourceFilesGone`), then store the new link. The link moves only once
 * every announcement was taken (its job is queued), so a failed poll is repeated from the same place; importing ignores a
 * file version it already read (same eTag).
 * Once a day every file in the folders is announced: a version whose reading was lost is not a change any more, so the delta
 * query never names it again.
 */
@Injectable()
export class PollFolders {
  constructor(
    @Inject(SOURCE_FILES) private readonly files: SourceFilesPort,
    @Inject(INTEGRATION_STATE) private readonly state: IntegrationStateStore,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async run(): Promise<PollResult> {
    const token = await this.state.get(DELTA_STATE_KEY);
    const changes = await this.files.pollChanges(token);
    for (let i = 0; i < changes.goneItemIds.length; i += GONE_CHUNK) {
      await this.bus.publishOrFail(SourceFilesGone, { itemIds: changes.goneItemIds.slice(i, i + GONE_CHUNK) });
    }
    for (const file of changes.files) await this.announce(file);
    await this.state.set(DELTA_STATE_KEY, changes.nextToken);
    await this.state.set(LAST_POLL_STATE_KEY, this.clock.now().toISOString());
    // The first poll is a full listing already.
    if (token === null) await this.state.set(LAST_LISTING_STATE_KEY, this.clock.now().toISOString());
    else if (await this.listingDue()) await this.announceAll(changes.files);
    return { changed: changes.files.length, gone: changes.goneItemIds.length };
  }

  private async listingDue(): Promise<boolean> {
    const last = await this.state.get(LAST_LISTING_STATE_KEY);
    return last === null || this.clock.now().getTime() - Date.parse(last) >= LISTING_INTERVAL_MS;
  }

  /** The listing's own delta link is not stored: it would skip what left the folders since the stored one. */
  private async announceAll(announced: readonly RemoteFile[]): Promise<void> {
    const done = new Set(announced.map((f) => `${f.itemId} ${f.eTag}`));
    const { files } = await this.files.pollChanges(null);
    for (const file of files) if (!done.has(`${file.itemId} ${file.eTag}`)) await this.announce(file);
    await this.state.set(LAST_LISTING_STATE_KEY, this.clock.now().toISOString());
  }

  private announce(file: RemoteFile): Promise<void> {
    return this.bus.publishOrFail(SourceFileChanged, {
      sourceFileRef: sharepointRef(file.itemId),
      logType: file.logType,
      eTag: file.eTag,
      fileName: file.name,
      folderPath: file.folderPath,
      lastModifiedAt: file.lastModifiedAt,
      sizeBytes: file.sizeBytes,
      origin: 'sharepoint',
      uploadedBy: null,
    });
  }
}
