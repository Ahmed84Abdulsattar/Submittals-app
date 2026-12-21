import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ProblemException } from '../../../common';
import { RegisterIndexBusyError } from '../domain/errors';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

describe('SubmittalsErrorInterceptor', () => {
  it('answers a register index still being built with 503 SERVICE_BUSY and Retry-After (ADR-0029)', async () => {
    const headers = new Map<string, string>();
    const context = {
      switchToHttp: () => ({ getResponse: () => ({ setHeader: (name: string, value: string) => headers.set(name, value) }) }),
    } as unknown as ExecutionContext;
    const next: CallHandler = { handle: () => throwError(() => new RegisterIndexBusyError()) };
    const error: unknown = await lastValueFrom(new SubmittalsErrorInterceptor().intercept(context, next)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProblemException);
    expect((error as ProblemException).code).toBe('SERVICE_BUSY');
    expect(headers.get('Retry-After')).toBe('5');
  });
});
