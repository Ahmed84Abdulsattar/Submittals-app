import { MalwareScanUnavailableError } from '../domain/errors';
import type { ScanStatus, ScanVerdict } from '../domain/malware';
import type { MalwareScanPort } from './malware-scan-port';
import type { AttachmentRecord, AttachmentRepository, NewAttachment } from './ports';
import type { StoragePort } from './storage-port';

/** In-memory fakes of the attachment ports for the use-case tests. */
export class MemoryStorage implements StoragePort {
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

export class MemoryAttachments implements AttachmentRepository {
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
  setScanStatus(id: string, scanStatus: ScanStatus): Promise<void> {
    const record = this.records.get(id);
    if (record !== undefined) this.records.set(id, { ...record, scanStatus });
    return Promise.resolve();
  }
}

/** A real PDF header padded to `size` bytes (the content check reads the magic bytes). */
export const pdfBytes = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode('%PDF-').subarray(0, size));
  return bytes;
};
export const file = (name: string, size = 8, declaredType = '') => ({ originalName: name, declaredType, bytes: pdfBytes(size) });
export const input = (f: { originalName: string; declaredType: string; bytes: Uint8Array } | undefined, submittalId = 's1') => ({ projectId: 'p1', submittalId, uploadedById: 'u1', file: f });

/** No scanner configured (MALWARE_SCAN_DRIVER=none). */
export const noScan: MalwareScanPort = {
  scanning: false,
  scan: () => Promise.reject(new MalwareScanUnavailableError('no scanner')),
};

/** A scanner that answers `verdict` (null: no verdict, the daemon is down) and counts what it scanned. */
export function fakeScanner(verdict: ScanVerdict | null): MalwareScanPort & { scanned: number } {
  return {
    scanning: true,
    scanned: 0,
    scan(): Promise<ScanVerdict> {
      this.scanned += 1;
      return verdict === null ? Promise.reject(new MalwareScanUnavailableError('connection refused')) : Promise.resolve(verdict);
    },
  };
}
