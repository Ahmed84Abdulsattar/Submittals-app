import { describe, expect, it } from 'vitest';
import type { DbClient, TransactionRunner } from '../../../database';
import type { StoragePort } from '../../files';
import { PrismaFileRepository } from './prisma-file.repository';
import { PrismaKeptUploads } from './prisma-kept-uploads';
import { deletedFileNoteKey, handCopyToSweep } from './sweep-note';

interface Note {
  readonly key: string;
  readonly value: string;
  readonly updatedAt: Date;
}
type Upsert = { where: { key: string }; create: { key: string; value: string } };

/** `integration_state` plus the deletes of `deleteWithRuns`, in memory; `refuse` makes the file delete hit a foreign key. */
function fakeDb(storageKey: string | null, refuse = false) {
  const notes = new Map<string, Note>();
  const ok = () => Promise.resolve({ count: 0 });
  const db = {
    integrationState: {
      upsert: ({ create }: Upsert) => Promise.resolve(void notes.set(create.key, { ...create, updatedAt: new Date('2026-12-20T00:00:00Z') })),
      findMany: () => Promise.resolve([...notes.values()]),
    },
    syncRun: { findMany: () => Promise.resolve([{ id: 'r1' }]), deleteMany: ok },
    rowWarning: { deleteMany: ok },
    skippedRow: { deleteMany: ok },
    reviewRow: { deleteMany: ok },
    syncHold: { deleteMany: ok },
    sourceFile: {
      delete: () => (refuse ? Promise.reject(Object.assign(new Error('fk'), { code: 'P2003' })) : Promise.resolve({ storageKey })),
      findMany: () => Promise.resolve([]),
    },
  };
  const tx = { current: () => db } as unknown as TransactionRunner;
  return { notes, db: db as unknown as DbClient, tx };
}

describe('handing a deleted file\'s copy to the sweep', () => {
  it('notes an uploaded copy under the upload-note prefix, nothing for SharePoint or no reference', async () => {
    const { notes, db } = fakeDb(null);
    await handCopyToSweep(db, 'f1', 'upload:2026/abc.xlsx');
    await handCopyToSweep(db, 'f2', 'sp:item-1');
    await handCopyToSweep(db, 'f3', null);
    expect([...notes.keys()]).toEqual([deletedFileNoteKey('f1')]);
    expect(deletedFileNoteKey('f1')).toBe('legacy-upload.pruned.f1');
    expect(JSON.parse(notes.get('legacy-upload.pruned.f1')?.value ?? '')).toEqual({ uploadedBy: null, storageKey: 'upload:2026/abc.xlsx' });
  });

  it('the sweep reads the note back as the copy to check', async () => {
    const { tx, db } = fakeDb(null);
    await handCopyToSweep(db, 'f1', 'upload:k1');
    const uploads = new PrismaKeptUploads(tx, {} as StoragePort);
    expect(await uploads.notedBefore(new Date('2026-12-23T00:00:00Z'))).toEqual([{ id: 'legacy-upload.pruned.f1', ref: 'upload:k1' }]);
  });

  it('an admin delete (deleteWithRuns) notes the copy of the deleted file, and nothing when the database keeps it', async () => {
    const deleted = fakeDb('upload:k1');
    expect(await new PrismaFileRepository(deleted.tx).deleteWithRuns('f1')).toBe(true);
    expect([...deleted.notes.keys()]).toEqual(['legacy-upload.pruned.f1']);

    const kept = fakeDb('upload:k1', true);
    expect(await new PrismaFileRepository(kept.tx).deleteWithRuns('f1')).toBe(false);
    expect(kept.notes.size).toBe(0);
  });
});
