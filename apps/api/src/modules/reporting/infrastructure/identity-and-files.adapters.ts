import { Inject, Injectable } from '@nestjs/common';
import { UserDirectory as IdentityUsers } from '../../identity';
import { ActiveSourceFiles, type ActiveSourceFile } from '../../importing';
import type { SourceFileDirectory, SourceFileStamp, UserDirectory } from '../application/ports';

/** The closer's display name, through the public API of `identity`. */
@Injectable()
export class UserNamesAdapter implements UserDirectory {
  constructor(@Inject(IdentityUsers) private readonly users: IdentityUsers) {}

  names(userIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return this.users.getUserNames([...new Set(userIds)]);
  }
}

/** The ACTIVE source files of a project ("last saved" stamps), through the public API of `importing`. */
@Injectable()
export class SourceFilesAdapter implements SourceFileDirectory {
  constructor(@Inject(ActiveSourceFiles) private readonly files: ActiveSourceFiles) {}

  async activeFiles(projectId: string): Promise<readonly SourceFileStamp[]> {
    const files = await this.files.listActiveSourceFiles(projectId);
    return files.map(toStamp);
  }

  async activeFilesOf(projectIds: readonly string[]): Promise<ReadonlyMap<string, readonly SourceFileStamp[]>> {
    const files = await this.files.listActiveSourceFilesOf(projectIds);
    return new Map([...files].map(([id, list]) => [id, list.map(toStamp)] as const));
  }
}

const toStamp = (f: ActiveSourceFile): SourceFileStamp => ({ id: f.id, logType: f.logType, eTag: f.eTag, lastSavedAt: f.lastSavedAt });
