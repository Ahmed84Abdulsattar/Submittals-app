import { MAX_ATTACHMENT_BYTES } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import {
  AttachmentContentRefusedError,
  AttachmentDeleteNotAllowedError,
  AttachmentFileMissingError,
  AttachmentNotFoundError,
  AttachmentTargetNotFoundError,
  AttachmentTooLargeError,
  AttachmentTypeNotAllowedError,
} from '../domain/errors';
import { DeleteAttachment } from './delete-attachment';
import { DownloadAttachment } from './download-attachment';
import { buildMsSampleWorkbook } from '@innovo/importer/fixtures';
import { ImmediateUnitOfWork, RecordingAuditTrail as MemoryAudit } from '../../../platform/persistence/testing';
import { MemoryAttachments, MemoryStorage, file, input, noScan, pdfBytes } from './attachments.fakes.fixture';
import type { Actor } from './ports';
import { UploadAttachment } from './upload-attachment';

const directly = new ImmediateUnitOfWork();

function setup() {
  const repo = new MemoryAttachments();
  const storage = new MemoryStorage();
  const audit = new MemoryAudit();
  return { repo, storage, audit, upload: new UploadAttachment(repo, storage, audit, directly, noScan) };
}

describe('UploadAttachment', () => {
  it('stores the bytes under a key of the project and row and returns the contract attachment', async () => {
    const { upload, storage } = setup();
    const result = await upload.execute(input(file('../My Plan.PDF', 8, 'application/pdf')));
    expect(result).toMatchObject({ fileName: 'My_Plan.PDF', contentType: 'application/pdf', sizeBytes: 8, uploadedBy: { id: 'u1' } });
    expect(result.downloadUrl).toBe(`/api/projects/p1/submittals/s1/attachments/${result.id}`);
    expect([...storage.blobs.keys()]).toEqual([`attachments/p1/s1/${result.id}`]);
  });

  it('refuses unknown rows, a missing file, other types, wrong declarations and big files', async () => {
    const { upload, storage } = setup();
    await expect(upload.execute(input(file('a.pdf'), 'other'))).rejects.toBeInstanceOf(AttachmentTargetNotFoundError);
    await expect(upload.execute(input(undefined))).rejects.toBeInstanceOf(AttachmentFileMissingError);
    await expect(upload.execute(input(file('run.exe')))).rejects.toBeInstanceOf(AttachmentTypeNotAllowedError);
    await expect(upload.execute(input(file('a.pdf', 8, 'text/html')))).rejects.toBeInstanceOf(AttachmentTypeNotAllowedError);
    await expect(upload.execute(input(file('a.pdf', MAX_ATTACHMENT_BYTES + 1)))).rejects.toBeInstanceOf(AttachmentTooLargeError);
    expect(storage.blobs.size).toBe(0);
  });

  it('refuses bytes that are not the type of the name, macro-enabled Office files and text that is not UTF-8', async () => {
    const { upload, storage } = setup();
    const named = (originalName: string, bytes: Uint8Array) => input({ originalName, declaredType: '', bytes });
    const refusal = (originalName: string, bytes: Uint8Array) =>
      upload.execute(named(originalName, bytes)).then(() => null, (error: unknown) => (error instanceof AttachmentContentRefusedError ? error.reason : error));
    expect(await refusal('plan.pdf', new TextEncoder().encode('<html>'))).toBe('CONTENT_MISMATCH');
    expect(await refusal('photo.png', pdfBytes(8))).toBe('CONTENT_MISMATCH');
    // A zip (PK 03 04) carrying a VBA project: a .xlsm renamed to .xlsx (the zip details are tested in packages/domain).
    const macro = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode('xl/vbaProject.bin')]);
    expect(await refusal('book.xlsx', macro)).toBe('MACRO_ENABLED');
    expect(await refusal('notes.txt', new Uint8Array([0x41, 0, 0x42]))).toBe('TEXT_NOT_PLAIN');
    expect(storage.blobs.size).toBe(0);
    const xlsx = await upload.execute(named('log.xlsx', buildMsSampleWorkbook()));
    expect(xlsx.contentType).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });

  it('audits the upload with the uploader, the row and the stored name', async () => {
    const { upload, audit } = setup();
    const saved = await upload.execute(input(file('../a b.pdf')));
    expect(audit.entries).toEqual([
      {
        action: 'attachment.uploaded',
        entityType: 'attachment',
        entityId: saved.id,
        projectId: 'p1',
        actorId: 'u1',
        after: { submittalId: 's1', fileName: 'a_b.pdf', contentType: 'application/pdf', sizeBytes: 8 },
      },
    ]);
  });

  it('removes the stored bytes again when the record cannot be saved', async () => {
    const { upload, repo, storage } = setup();
    repo.failInsert = true;
    await expect(upload.execute(input(file('a.pdf')))).rejects.toThrow('database down');
    expect(storage.blobs.size).toBe(0);
  });
});

describe('DeleteAttachment and DownloadAttachment', () => {
  const actor = (over: Partial<Actor> = {}): Actor => ({ userId: 'u2', isAdmin: false, canCorrect: false, ...over });

  it('lets the uploader, a Technical Manager or an admin delete, and nobody else', async () => {
    const { upload, repo, storage } = setup();
    const remove = new DeleteAttachment(repo, storage, new MemoryAudit(), directly);
    const make = async () => (await upload.execute(input(file('a.pdf')))).id;
    await expect(remove.execute(actor(), 'p1', 's1', await make())).rejects.toBeInstanceOf(AttachmentDeleteNotAllowedError);
    for (const allowed of [actor({ userId: 'u1' }), actor({ isAdmin: true }), actor({ canCorrect: true })]) {
      const id = await make();
      await remove.execute(allowed, 'p1', 's1', id);
      expect(repo.records.has(id)).toBe(false);
    }
    expect(storage.blobs.size).toBe(1);
    await expect(remove.execute(actor(), 'p1', 's1', 'missing')).rejects.toBeInstanceOf(AttachmentNotFoundError);
  });

  it('audits a delete with the deleting user and what was removed', async () => {
    const { upload, repo, storage } = setup();
    const audit = new MemoryAudit();
    const saved = await upload.execute(input(file('a.pdf')));
    await new DeleteAttachment(repo, storage, audit, directly).execute(actor({ isAdmin: true }), 'p1', 's1', saved.id);
    expect(audit.entries).toEqual([
      {
        action: 'attachment.deleted',
        entityType: 'attachment',
        entityId: saved.id,
        projectId: 'p1',
        actorId: 'u2',
        before: { submittalId: 's1', fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 8 },
      },
    ]);
  });

  it('downloads the stored bytes with the stored name and type, and answers not found when the bytes are gone', async () => {
    const { upload, repo, storage } = setup();
    const download = new DownloadAttachment(repo, storage, new MemoryAudit(), noScan);
    const saved = await upload.execute(input(file('a.pdf', 6)));
    expect(await download.execute('u2', 'p1', 's1', saved.id)).toMatchObject({ fileName: 'a.pdf', contentType: 'application/pdf' });
    await storage.delete(`attachments/p1/s1/${saved.id}`);
    await expect(download.execute('u2', 'p1', 's1', saved.id)).rejects.toBeInstanceOf(AttachmentNotFoundError);
  });

  it('audits every download with the reader, the project and the file; a missing file is not audited', async () => {
    const { upload, repo, storage } = setup();
    const audit = new MemoryAudit();
    const saved = await upload.execute(input(file('a.pdf', 6)));
    await new DownloadAttachment(repo, storage, audit, noScan).execute('u2', 'p1', 's1', saved.id);
    expect(audit.entries).toEqual([
      {
        action: 'attachment.downloaded',
        entityType: 'attachment',
        entityId: saved.id,
        projectId: 'p1',
        actorId: 'u2',
        before: { submittalId: 's1', fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 6 },
      },
    ]);
    await expect(new DownloadAttachment(repo, storage, audit, noScan).execute('u2', 'p1', 's1', 'missing')).rejects.toBeInstanceOf(AttachmentNotFoundError);
    expect(audit.entries).toHaveLength(1);
  });
});
