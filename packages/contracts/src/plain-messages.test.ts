import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { IssueCreateSchema, RecloseSnapshotSchema } from './index';

const first = (schema: z.ZodType, value: unknown) => schema.safeParse(value).error?.issues[0]?.message;

describe('plain validation messages', () => {
  it('says the length of a text in plain words', () => {
    expect(first(RecloseSnapshotSchema.shape.reason, 'short')).toBe('Write at least 10 characters.');
    expect(first(IssueCreateSchema.shape.title, 'x'.repeat(201))).toBe('Use at most 200 characters.');
    expect(first(z.string().min(1), '')).toBe('This field is required.');
    expect(first(z.string(), undefined)).toBe('This field is required.');
  });

  it('covers numbers, lists and e-mail addresses', () => {
    expect(first(z.number().min(1), 0)).toBe('Enter 1 or more.');
    expect(first(z.number().max(365), 400)).toBe('Enter 365 or less.');
    expect(first(z.number(), Number.NaN)).toBe('Enter a number.');
    expect(first(z.number().int(), 1.5)).toBe('Enter a whole number.');
    expect(first(z.array(z.string()).min(1), [])).toBe('Choose at least 1.');
    expect(first(z.email(), 'x')).toBe('Enter a valid e-mail address.');
  });

  it('leaves a message written in the schema alone', () => {
    expect(first(z.string().min(5, 'Own words'), 'x')).toBe('Own words');
  });
});
