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
import type { Actor, AttachmentAuditEntry, AttachmentRecord, AttachmentRepository, NewAttachment } from './ports';
import type { StoragePort } from './storage-port';
import { UploadAttachment } from './upload-attachment';

class MemoryStorage implements StoragePort {
  readonly blobs = new Map<string, Uint8Array>();
  put(key: string, bytes: Uint8Array): Promise<void> {
    this.blobs.set(key, bytes);
    return Promise.resolve();
  }
  get(key: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.blobs.get(key) ?? null);
  }
  delete(key: string): Promise<void> {
    this.blobs.delete(key);
    return Promise.resolve();
  }
  exists(key: string): Promise<boolean> {
    return Promise.resolve(this.blobs.has(key));
  }
}

class MemoryAttachments implements AttachmentRepository {
  readonly records = new Map<string, AttachmentRecord>();
  failInsert = false;
  submittalExists = (_projectId: string, submittalId: string) => Promise.resolve(submittalId === 's1');
  list = () => Promise.resolve([...this.records.values()]);
  find = (_p: string, _s: string, id: string) => Promise.resolve(this.records.get(id) ?? null);
  insert(a: NewAttachment): Promise<AttachmentRecord> {
    if (this.failInsert) return Promise.reject(new TypeError('database down'));
    const record: AttachmentRecord = { ...a, uploadedBy: { id: a.uploadedById, name: 'Uploader' }, createdAt: new Date('2026-10-19T08:00:00Z') };
    this.records.set(a.id, record);
    return Promise.resolve(record);
  }
  remove(id: string): Promise<void> {
    this.records.delete(id);
    return Promise.resolve();
  }
}

/** A real PDF header padded to `size` bytes (the content check reads the magic bytes). */
const pdfBytes = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode('%PDF-').subarray(0, size));
  return bytes;
};
const file = (name: string, size = 8, declaredType = '') => ({ originalName: name, declaredType, bytes: pdfBytes(size) });
const input = (f: { originalName: string; declaredType: string; bytes: Uint8Array } | undefined, submittalId = 's1') => ({ projectId: 'p1', submittalId, uploadedById: 'u1', file: f });

class MemoryAudit {
  readonly entries: AttachmentAuditEntry[] = [];
  record(entry: AttachmentAuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

const directly = { run: <T>(work: () => Promise<T>) => work() };

function setup() {
  const repo = new MemoryAttachments();
  const storage = new MemoryStorage();
  const audit = new MemoryAudit();
  return { repo, storage, audit, upload: new UploadAttachment(repo, storage, audit, directly) };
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

  it('refuses bytes that are not the type of the name, macro-enabled Office files and text that is not UTF-8 (M3)', async () => {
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

  it('audits the upload with the uploader, the row and the stored name (L5)', async () => {
    const { upload, audit } = setup();
    const saved = await upload.execute(input(file('../a b.pdf')));
    expect(audit.entries).toEqual([
      {
        projectId: 'p1',
        actorId: 'u1',
        action: 'attachment.uploaded',
        attachmentId: saved.id,
        detail: { submittalId: 's1', fileName: 'a_b.pdf', contentType: 'application/pdf', sizeBytes: 8 },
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

  it('audits a delete with the deleting user and what was removed (L5)', async () => {
    const { upload, repo, storage } = setup();
    const audit = new MemoryAudit();
    const saved = await upload.execute(input(file('a.pdf')));
    await new DeleteAttachment(repo, storage, audit, directly).execute(actor({ isAdmin: true }), 'p1', 's1', saved.id);
    expect(audit.entries).toEqual([
      {
        projectId: 'p1',
        actorId: 'u2',
        action: 'attachment.deleted',
        attachmentId: saved.id,
        detail: { submittalId: 's1', fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 8 },
      },
    ]);
  });

  it('downloads the stored bytes with the stored name and type, and answers not found when the bytes are gone', async () => {
    const { upload, repo, storage } = setup();
    const download = new DownloadAttachment(repo, storage);
    const saved = await upload.execute(input(file('a.pdf', 6)));
    expect(await download.execute('p1', 's1', saved.id)).toMatchObject({ fileName: 'a.pdf', contentType: 'application/pdf' });
    await storage.delete(`attachments/p1/s1/${saved.id}`);
    await expect(download.execute('p1', 's1', saved.id)).rejects.toBeInstanceOf(AttachmentNotFoundError);
  });
});
