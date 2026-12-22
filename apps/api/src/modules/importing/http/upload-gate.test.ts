import 'reflect-metadata';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { lastValueFrom, of, type Observable } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { UPLOAD_MAX_CONCURRENT, UPLOAD_SLOTS } from '../../../common';
import { UploadController } from './upload.controller';

const contextOf = (userId: string): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ auth: { user: { id: userId } } }), getResponse: () => ({ setHeader: () => undefined }) }),
  }) as unknown as ExecutionContext;

describe('log upload route', () => {
  it('has its own upload slots: with every attachment slot held, a log upload still runs', async () => {
    const interceptors: unknown = Reflect.getMetadata(INTERCEPTORS_METADATA, UploadController.prototype.analyse);
    const gate = (interceptors as readonly NestInterceptor[])[0];
    expect(gate).toBeDefined();
    const held = await Promise.all(Array.from({ length: UPLOAD_MAX_CONCURRENT }, (_, i) => UPLOAD_SLOTS.files.take(`attachment-${i}`)));
    try {
      expect(held.every((slot) => typeof slot === 'function')).toBe(true);
      const handler: CallHandler = { handle: () => of('analysed') };
      const reply = gate?.intercept(contextOf('importer'), handler) as Observable<string>;
      expect(await lastValueFrom(reply)).toBe('analysed');
    } finally {
      for (const slot of held) if (typeof slot === 'function') slot();
    }
    expect(UPLOAD_SLOTS.files.load.running).toBe(0);
  });
});
