import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { TransactionRunner } from '../../../database';
import { actorContext } from '../../../platform/actor-context';
import { FixedClock } from '../../../platform/clock';
import type { StoragePort } from '../../files';
import { RegisterUpload } from '../../integrations/sharepoint';
import { PrismaKeptUploads } from '../infrastructure/prisma-kept-uploads';
import { SweepUploads } from './sweep-uploads.use-case';

const NOW = new Date('2026-12-17T02:40:00Z');
const hoursAgo = (hours: number): Date => new Date(NOW.getTime() - hours * 3_600_000);

interface Query {
  readonly where: { key: string | { startsWith: string }; updatedAt?: { lt?: Date; gte?: Date }; storageKey?: { in: string[] } };
}

/** `integration_state`, `source_files` and the storage in memory, under the real adapter. */
function setup() {
  const notes = new Map<string, { value: string; updatedAt: Date }>();
  const files: { storageKey: string | null }[] = [];
  const stored = new Set(['attachments/a.pdf', 'project-images/p.png']);
  const remove = vi.fn((key: string) => Promise.resolve(void stored.delete(key)));
  const db = {
    integrationState: {
      findMany: ({ where: { key, updatedAt } }: Query) =>
        Promise.resolve(
          [...notes]
            .filter(([k, n]) => typeof key !== 'string' && k.startsWith(key.startsWith) && (updatedAt?.lt === undefined || n.updatedAt < updatedAt.lt) && (updatedAt?.gte === undefined || n.updatedAt >= updatedAt.gte))
            .map(([k, n]) => ({ key: k, ...n })),
        ),
      deleteMany: ({ where: { key } }: Query) => Promise.resolve(void (typeof key === 'string' && notes.delete(key))),
    },
    sourceFile: { findMany: ({ where }: Query) => Promise.resolve(files.filter((f) => f.storageKey !== null && where.storageKey?.in.includes(f.storageKey))) },
  };
  const uploads = new PrismaKeptUploads({ current: () => db } as unknown as TransactionRunner, { delete: remove } as unknown as StoragePort);
  const note = (id: string, ref: string | null, at: Date): void => {
    notes.set(`legacy-upload.${id}`, { value: ref === null ? 'not json' : JSON.stringify({ storageKey: ref }), updatedAt: at });
    if (ref !== null) stored.add(`log-uploads/${ref.slice('upload:'.length)}`);
  };
  return { notes, files, stored, remove, note, sweep: new SweepUploads(uploads, new FixedClock(NOW)) };
}

describe('SweepUploads', () => {
  it('deletes the copies nobody used after two days: an analysed upload with its note, a failed import', async () => {
    const w = setup();
    w.note('copy.a', 'upload:a', hoursAgo(49));
    w.note('1f0c', 'upload:a', hoursAgo(49)); // the analysed upload itself
    w.note('copy.b', 'upload:b', hoursAgo(72));
    await w.sweep.execute();
    expect([...w.stored].sort()).toEqual(['attachments/a.pdf', 'project-images/p.png']);
    expect(w.notes.size).toBe(0);
  });

  it('keeps every copy a source file names, whatever its status, and a young or re-used one', async () => {
    const w = setup();
    w.note('copy.used', 'upload:used', hoursAgo(100));
    w.files.push({ storageKey: 'upload:used' }, { storageKey: null });
    w.note('copy.young', 'upload:young', hoursAgo(47));
    w.note('copy.again', 'upload:again', hoursAgo(100));
    w.note('2b7d', 'upload:again', hoursAgo(1)); // waits for its import
    expect(await w.sweep.execute()).toEqual({ deleted: 0, kept: 2, failed: 0 });
    expect(w.remove).not.toHaveBeenCalled();
    // The used ones need no note any more: the file row names them.
    expect([...w.notes.keys()].sort()).toEqual(['legacy-upload.2b7d', 'legacy-upload.copy.young']);
  });

  it('deletes nothing for a note it cannot read, or a reference that is not a copy of ours', async () => {
    const w = setup();
    w.note('copy.x', null, hoursAgo(100));
    w.notes.set('legacy-upload.copy.y', { value: JSON.stringify({ storageKey: 'attachments/a.pdf' }), updatedAt: hoursAgo(100) });
    w.notes.set('legacy-upload.copy.z', { value: JSON.stringify({ storageKey: 'sp:item-1' }), updatedAt: hoursAgo(100) });
    await w.sweep.execute();
    expect(w.remove).not.toHaveBeenCalled();
    expect(w.stored.has('attachments/a.pdf')).toBe(true);
  });

  it('tries again the next night when the storage does not answer', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const w = setup();
    w.note('copy.a', 'upload:a', hoursAgo(50));
    w.remove.mockRejectedValueOnce(new Error('timeout'));
    expect(await w.sweep.execute()).toMatchObject({ deleted: 0, failed: 1 });
    expect(error).toHaveBeenCalledTimes(1);
    expect(await w.sweep.execute()).toMatchObject({ deleted: 1, failed: 0 });
    error.mockRestore();
  });
});

describe('RegisterUpload', () => {
  it('notes the copy, with its uploader, before the bytes are written', async () => {
    const order: string[] = [];
    const state = { get: () => Promise.resolve(null), delete: () => Promise.resolve(), set: vi.fn((key: string, value: string) => Promise.resolve(void order.push(`${key} ${value}`))) };
    const store = { put: () => Promise.reject(new Error('disk full')), get: () => Promise.resolve(null) };
    const keep = new RegisterUpload(store, state);
    const upload = () => keep.execute(new Uint8Array([1]));
    await expect(actorContext.runAs({ kind: 'user', userId: 'u1', role: 'ENGINEER' }, upload)).rejects.toThrow('disk full');
    expect(order[0]).toMatch(/^legacy-upload\.copy\.([0-9a-f-]{36}) \{"uploadedBy":"u1","storageKey":"upload:\1"\}$/);
  });
});
