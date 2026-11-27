import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../../database';
import type {
  AttachmentRecord,
  AttachmentRepository,
  NewAttachment,
} from '../application/ports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Row {
  id: string;
  projectId: string;
  submittalId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedBy: string;
  createdAt: Date;
}

@Injectable()
export class PrismaAttachmentRepository implements AttachmentRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async submittalExists(projectId: string, submittalId: string): Promise<boolean> {
    if (!UUID.test(submittalId)) return false;
    const row = await this.tx
      .current()
      .submittalRow.findFirst({ where: { id: submittalId, projectId }, select: { id: true } });
    return row !== null;
  }

  async list(projectId: string, submittalId: string): Promise<AttachmentRecord[]> {
    if (!UUID.test(submittalId)) return [];
    const rows = await this.tx.current().attachment.findMany({
      where: { projectId, submittalId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return this.withNames(rows);
  }

  async find(
    projectId: string,
    submittalId: string,
    attachmentId: string,
  ): Promise<AttachmentRecord | null> {
    if (!UUID.test(submittalId) || !UUID.test(attachmentId)) return null;
    const row = await this.tx
      .current()
      .attachment.findFirst({ where: { id: attachmentId, projectId, submittalId } });
    return row === null ? null : ((await this.withNames([row]))[0] ?? null);
  }

  async insert(attachment: NewAttachment): Promise<AttachmentRecord> {
    const row = await this.tx.current().attachment.create({
      data: {
        id: attachment.id,
        projectId: attachment.projectId,
        submittalId: attachment.submittalId,
        fileName: attachment.fileName,
        contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes,
        storageKey: attachment.storageKey,
        sha256: attachment.sha256,
        uploadedBy: attachment.uploadedById,
        createdBy: attachment.uploadedById,
      },
    });
    const [record] = await this.withNames([row]);
    if (record === undefined) throw new TypeError('attachment vanished after insert');
    return record;
  }

  async remove(attachmentId: string): Promise<void> {
    await this.tx.current().attachment.delete({ where: { id: attachmentId } });
  }

  /** Joins the uploader's display name (users live in `identity`; only id and name are read). */
  private async withNames(rows: readonly Row[]): Promise<AttachmentRecord[]> {
    const ids = [...new Set(rows.map((r) => r.uploadedBy))];
    const users = await this.tx
      .current()
      .user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      submittalId: row.submittalId,
      fileName: row.fileName,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
      storageKey: row.storageKey,
      uploadedBy: { id: row.uploadedBy, name: names.get(row.uploadedBy) ?? 'Unknown user' },
      createdAt: row.createdAt,
    }));
  }
}
