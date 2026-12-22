import 'reflect-metadata';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { UploadGate } from '../../../common';
import { AttachmentsController } from './attachments.controller';

describe('attachment upload route', () => {
  it('takes a slot of the upload gate before the file interceptor buffers the body', () => {
    const interceptors: unknown = Reflect.getMetadata(INTERCEPTORS_METADATA, AttachmentsController.prototype.uploadAttachment);
    expect(Array.isArray(interceptors)).toBe(true);
    const list = interceptors as readonly unknown[];
    expect(list).toHaveLength(2);
    expect(list[0]?.constructor).toBe(UploadGate().constructor);
  });
});
