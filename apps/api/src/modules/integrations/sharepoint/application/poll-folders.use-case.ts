import { Inject, Injectable } from '@nestjs/common';
import { EVENT_BUS, type EventBus } from '../../../../platform/events';
import { SourceFileChanged, SourceFilesGone } from './events';
import { DELTA_STATE_KEY, INTEGRATION_STATE, LAST_POLL_STATE_KEY, SOURCE_FILES } from './ports';
import type { IntegrationStateStore, RemoteFile, SourceFilesPort } from './ports';
import { sharepointRef } from '../domain/source-ref';

export interface PollResult {
  readonly changed: number;
  readonly gone: number;
}

/** Ids announced at once: a library-wide change must not make one huge message. */
const GONE_CHUNK = 500;

/**
 * One poll of the watched folders: ask the port for the changes since the stored delta link, announce each changed file
 * (`SourceFileChanged`) and the files that left (`SourceFilesGone`), then store the new link. The link moves only after every announcement was made, so a failed
 * poll is repeated from the same place; importing ignores a file version it already read (same eTag).
 */
@Injectable()
export class PollFolders {
  constructor(
    @Inject(SOURCE_FILES) private readonly files: SourceFilesPort,
    @Inject(INTEGRATION_STATE) private readonly state: IntegrationStateStore,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
  ) {}

  async run(): Promise<PollResult> {
    const token = await this.state.get(DELTA_STATE_KEY);
    const changes = await this.files.pollChanges(token);
    for (let i = 0; i < changes.goneItemIds.length; i += GONE_CHUNK) {
      await this.bus.publish(SourceFilesGone, { itemIds: changes.goneItemIds.slice(i, i + GONE_CHUNK) });
    }
    for (const file of changes.files) await this.announce(file);
    await this.state.set(DELTA_STATE_KEY, changes.nextToken);
    await this.state.set(LAST_POLL_STATE_KEY, new Date().toISOString());
    return { changed: changes.files.length, gone: changes.goneItemIds.length };
  }

  private announce(file: RemoteFile): Promise<void> {
    return this.bus.publish(SourceFileChanged, {
      sourceFileRef: sharepointRef(file.itemId),
      logType: file.logType,
      eTag: file.eTag,
      fileName: file.name,
      folderPath: file.folderPath,
      lastModifiedAt: file.lastModifiedAt,
      origin: 'sharepoint',
      uploadedBy: null,
    });
  }
}
