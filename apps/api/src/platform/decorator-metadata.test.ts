import 'reflect-metadata';
import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

@Injectable()
class Repository {
  readonly name = 'repo';
}

@Injectable()
class UseCase {
  constructor(readonly repository: Repository) {}
}

@Module({ providers: [Repository, UseCase] })
class SampleModule {}

/**
 * Guards the toolchain (ADR-0014): class-typed constructor parameters are injected without `@Inject` only when the
 * test transform (and the tsdown build) emit decorator metadata. Port tokens (interfaces) still need `@Inject(TOKEN)`.
 */
describe('decorator metadata', () => {
  it('lets Nest inject a class by its constructor parameter type', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [SampleModule] }).compile();
    expect(moduleRef.get(UseCase).repository.name).toBe('repo');
  });
});
