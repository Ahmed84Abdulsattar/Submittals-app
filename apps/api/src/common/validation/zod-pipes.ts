import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ProblemException } from '../problem/problem.exception';
import { fieldProblems } from '../problem/to-problem';

/**
 * Validates a JSON body against its contract schema: `@Body(new ZodBody(CreateUserSchema))`. The handler receives the
 * schema's output type. A missing body is treated as `{}` like the mock, so schemas with only optional fields work.
 */
export class ZodBody<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const parsed = this.schema.safeParse(value ?? {});
    if (!parsed.success)
      throw new ProblemException('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
    return parsed.data;
  }
}

/** A contract's `xxxQueryFromParams`: reads URL params and validates them (unknown params fail). */
export type QueryParser<T> = (params: URLSearchParams) => z.ZodSafeParseResult<T>;

/**
 * Validates a list query with the contract's own parser so the API reads the URL exactly as the web client wrote it:
 * `@Query(new ZodQuery(submittalQueryFromParams))`. A parameter sent twice, or nested (`a[b]=1`), is a 400.
 */
export class ZodQuery<T> implements PipeTransform<Record<string, unknown>, T> {
  constructor(private readonly parse: QueryParser<T>) {}

  transform(value: Record<string, unknown>): T {
    const params = new URLSearchParams();
    for (const [key, raw] of Object.entries(value)) {
      if (typeof raw !== 'string')
        throw new ProblemException('VALIDATION_FAILED', undefined, [
          { path: key, message: 'Send each query parameter once, as plain text.' },
        ]);
      params.set(key, raw);
    }
    const parsed = this.parse(params);
    if (!parsed.success)
      throw new ProblemException('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
    return parsed.data;
  }
}
