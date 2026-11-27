import { UPLOAD_TTL_HOURS } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { MockProblem } from '../problem';

/** Uploads of the one-step import wait here between analyse and commit (not project scoped: the project may not exist yet). */

const TTL_MS = UPLOAD_TTL_HOURS * 60 * 60 * 1000;
const bytesKey = (id: string): string => `import-upload:${id}`;
const metaKey = (id: string): string => `import-upload-meta:${id}`;

export interface ImportUploadMeta {
  readonly fileName: string;
  readonly format: 'UNIFIED' | 'LEGACY';
  readonly createdAt: string;
}

export interface StoredImportUpload extends ImportUploadMeta {
  readonly bytes: Uint8Array;
}

export async function storeImportUpload(
  ctx: HandlerContext,
  input: { fileName: string; bytes: Uint8Array; format: ImportUploadMeta['format'] },
): Promise<{ uploadId: string; expiresAt: string }> {
  const uploadId = ctx.newId();
  const meta: ImportUploadMeta = {
    fileName: input.fileName,
    format: input.format,
    createdAt: ctx.nowIso(),
  };
  await ctx.db.putBlob(bytesKey(uploadId), input.bytes);
  await ctx.db.putBlob(metaKey(uploadId), new TextEncoder().encode(JSON.stringify(meta)));
  return { uploadId, expiresAt: new Date(Date.parse(meta.createdAt) + TTL_MS).toISOString() };
}

const EXPIRED = 'That upload is no longer available; upload the file again.';
const expired = () =>
  new MockProblem('UPLOAD_EXPIRED', EXPIRED, [
    { path: '', message: EXPIRED, code: 'UPLOAD_EXPIRED' },
  ]);

/** 410 UPLOAD_EXPIRED for an unknown upload and after 24 hours (the rule id in `errors[0].code`). */
export async function loadImportUpload(
  ctx: HandlerContext,
  uploadId: string,
): Promise<StoredImportUpload> {
  const [bytes, rawMeta] = await Promise.all([
    ctx.db.blob(bytesKey(uploadId)),
    ctx.db.blob(metaKey(uploadId)),
  ]);
  if (bytes === null || rawMeta === null) throw expired();
  const meta = JSON.parse(new TextDecoder().decode(rawMeta)) as ImportUploadMeta;
  if (Date.parse(meta.createdAt) + TTL_MS < Date.parse(ctx.nowIso())) {
    await dropImportUpload(ctx, uploadId);
    throw expired();
  }
  return { ...meta, bytes };
}

export async function dropImportUpload(ctx: HandlerContext, uploadId: string): Promise<void> {
  await ctx.db.deleteBlob(bytesKey(uploadId));
  await ctx.db.deleteBlob(metaKey(uploadId));
}
