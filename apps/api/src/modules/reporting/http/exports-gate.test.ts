import 'reflect-metadata';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { ExportGateInterceptor } from '../../../common';
import { ExportsController } from './exports.controller';

describe('month-end export routes', () => {
  it('all go through the export gate (each file is built whole in memory)', () => {
    const handlers = [ExportsController.prototype.xlsx, ExportsController.prototype.allLogs, ExportsController.prototype.pdf];
    for (const handler of handlers) {
      const interceptors: unknown = Reflect.getMetadata(INTERCEPTORS_METADATA, handler);
      expect(interceptors, handler.name).toEqual([ExportGateInterceptor]);
    }
  });
});
