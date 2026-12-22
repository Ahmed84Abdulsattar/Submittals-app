import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { SOURCE_FILES, type SourceFilesPort } from '../../integrations/sharepoint';
import { ImportUndoNotPossibleError } from '../domain/errors';
import { parseStoredFile } from './parse-stored';
import { LEGACY_MAPPINGS, type Actor, type LegacyMappings, type ProjectRef, type StoredFile } from './ports';
import { RunApplier, type RunResult } from './run-applier';
import type { RunContext } from './run-context';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

export interface ReapplyInput {
  readonly actor: Actor;
  readonly file: StoredFile;
  readonly project: ProjectRef;
  readonly bytes: Uint8Array;
  /** A legacy file that replaces another legacy file (the one that is leaving). */
  readonly replacesFileId: string | null;
  readonly at: Date;
}

/**
 * Reads the kept copy of a file again and applies it as the project's current file (undo of a later import, "use this file
 * again", delete of the file in use, a review decision on the file in use). Must run inside the caller's unit of work.
 */
@Injectable()
export class FileRestorer {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(LEGACY_MAPPINGS) private readonly mappings: LegacyMappings,
    @Inject(RunApplier) private readonly applier: RunApplier,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
  ) {}

  /** The kept bytes; done before the transaction (it may call SharePoint storage). */
  async copyOf(file: StoredFile): Promise<Uint8Array> {
    if (file.storageKey === null) throw new ImportUndoNotPossibleError(`The stored copy of ${file.fileName} is gone, so it cannot be used again.`);
    return this.sources.download(file.storageKey);
  }

  async reapply(input: ReapplyInput): Promise<RunResult> {
    const { actor, file, project, bytes, at } = input;
    const parsed = await parseStoredFile(file, file.logType, project, bytes, { mappings: this.mappings, today: this.clock.today(), reader: this.reader });
    if (parsed.rejection !== null) throw new ImportUndoNotPossibleError(`The file ${file.fileName} can no longer be read: ${parsed.rejection.message}`);
    const ctx: RunContext = {
      actor,
      trigger: 'MANUAL',
      origin: file.origin,
      dryRun: false,
      fileId: file.id,
      runId: randomUUID(),
      fileName: file.fileName,
      sha256: file.sha256 ?? '',
      sizeBytes: bytes.byteLength,
      storageKey: file.storageKey,
      sharepoint:
        file.sharepointItemId === null
          ? null
          : { itemId: file.sharepointItemId, eTag: file.eTag ?? '', path: file.path, lastModifiedAt: file.lastModifiedAt },
      parsed,
      project,
      replacesFileId: input.replacesFileId,
      now: at,
      today: this.clock.today(),
      confirmed: true,
      // An undone switch left the old-format log in use: a current-template file puts it aside again (ADR-0011 A4).
      retireLegacy: file.source === 'UNIFIED',
      startedAt: at,
      createdProject: false,
      ownUpload: true,
      failIfBusy: false,
      createdBy: actor.userId,
    };
    return this.applier.execute(ctx);
  }
}
