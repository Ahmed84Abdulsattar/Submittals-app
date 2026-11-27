import { DEFAULT_PROJECT_IMAGE_FOCAL } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type {
  NewProjectImage,
  ProjectImageRepository,
  SavedProjectImage,
  StoredProjectImage,
} from '../application/project-image-ports';
import { isUuid, onlyUuids } from './uuid';

type ImageRow = Prisma.ProjectImageGetPayload<object>;

const toImage = (row: ImageRow): StoredProjectImage => ({
  id: row.id,
  projectId: row.projectId,
  bannerKey: row.bannerKey,
  thumbnailKey: row.thumbnailKey,
  bannerWidth: row.bannerWidth,
  bannerHeight: row.bannerHeight,
  thumbnailWidth: row.thumbnailWidth,
  thumbnailHeight: row.thumbnailHeight,
  focalX: row.focalX,
  focalY: row.focalY,
  version: row.version,
  uploadedAt: row.uploadedAt,
  updatedAt: row.updatedAt,
});

/** The bytes-free part of a photo: keys, sizes, who and when; the focal point starts at the default again. */
function columnsOf(image: NewProjectImage) {
  const { banner, thumb } = image.renditions;
  return {
    bannerKey: image.keys.banner,
    thumbnailKey: image.keys.thumb,
    bannerWidth: banner.width,
    bannerHeight: banner.height,
    bannerBytes: banner.bytes.byteLength,
    thumbnailWidth: thumb.width,
    thumbnailHeight: thumb.height,
    thumbnailBytes: thumb.bytes.byteLength,
    focalX: DEFAULT_PROJECT_IMAGE_FOCAL.focalX,
    focalY: DEFAULT_PROJECT_IMAGE_FOCAL.focalY,
    uploadedBy: image.uploadedBy,
    uploadedAt: image.at,
  };
}

/** `project_images` (1:1 with projects). The version trigger bumps `version` whenever a key changes. */
@Injectable()
export class PrismaProjectImageRepository implements ProjectImageRepository {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async find(projectId: string): Promise<StoredProjectImage | null> {
    if (!isUuid(projectId)) return null;
    const row = await this.db.projectImage.findUnique({ where: { projectId } });
    return row === null ? null : toImage(row);
  }

  /**
   * Inside the caller's transaction: locks the project row until the commit, so a replace and a remove of the same
   * photo run one after the other (each sees the other's row; no new row is deleted and its bytes orphaned).
   * False when the project is gone.
   */
  private async lockProject(projectId: string): Promise<boolean> {
    if (!isUuid(projectId)) return false;
    const locked = await this.db.$queryRaw<{ id: string }[]>`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
    return locked.length > 0;
  }

  async save(image: NewProjectImage): Promise<SavedProjectImage | null> {
    const { projectId } = image;
    if (!(await this.lockProject(projectId))) return null;
    const previous = await this.find(projectId);
    const columns = columnsOf(image);
    const row = await this.db.projectImage.upsert({
      where: { projectId },
      create: { projectId, createdBy: image.uploadedBy, ...columns },
      update: columns,
    });
    return { image: toImage(row), previous };
  }

  async setFocalPoint(projectId: string, focalX: number, focalY: number): Promise<StoredProjectImage | null> {
    if (!isUuid(projectId)) return null;
    const { count } = await this.db.projectImage.updateMany({ where: { projectId }, data: { focalX, focalY } });
    return count === 0 ? null : this.find(projectId);
  }

  async remove(projectId: string): Promise<StoredProjectImage | null> {
    if (!(await this.lockProject(projectId))) return null;
    const existing = await this.find(projectId);
    if (existing === null) return null;
    await this.db.projectImage.delete({ where: { id: existing.id } });
    return existing;
  }

  async findMany(projectIds: readonly string[]): Promise<Map<string, StoredProjectImage>> {
    const ids = onlyUuids(projectIds);
    if (ids.length === 0) return new Map();
    const rows = await this.db.projectImage.findMany({ where: { projectId: { in: ids } } });
    return new Map(rows.map((row) => [row.projectId, toImage(row)]));
  }
}
