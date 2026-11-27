import { Inject, Injectable } from '@nestjs/common';
import type { LogType } from '@innovo/domain';
import { FILE_REPOSITORY, type FileRepository, type StoredFile } from './ports';

/** The current unified file of a log, as other modules quote it (month-end stamp, "file last saved" on KPIs). */
export interface ActiveSourceFile {
  readonly id: string;
  readonly logType: LogType;
  readonly eTag: string | null;
  /** ISO 8601 UTC: the file's last-saved time. */
  readonly lastSavedAt: string;
}

/** Read-only view for `reporting` (it must not reach into the file tables). */
@Injectable()
export class ActiveSourceFiles {
  constructor(@Inject(FILE_REPOSITORY) private readonly files: FileRepository) {}

  async listActiveSourceFiles(projectId: string): Promise<ActiveSourceFile[]> {
    const files = await this.files.activeUnified(projectId, null);
    return files.map(toActive);
  }

  /** `listActiveSourceFiles` of many projects in one read (P1); every requested project is a key. */
  async listActiveSourceFilesOf(projectIds: readonly string[]): Promise<Map<string, ActiveSourceFile[]>> {
    const ids = [...new Set(projectIds)];
    const byProject = new Map<string, ActiveSourceFile[]>(ids.map((id) => [id, []]));
    for (const f of await this.files.activeUnifiedOf(ids)) if (f.projectId !== null) byProject.get(f.projectId)?.push(toActive(f));
    return byProject;
  }
}

const toActive = (f: StoredFile): ActiveSourceFile => ({ id: f.id, logType: f.logType, eTag: f.eTag, lastSavedAt: f.lastModifiedAt });
