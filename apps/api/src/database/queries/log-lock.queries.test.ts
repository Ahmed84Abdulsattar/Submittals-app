import { describe, expect, it } from 'vitest';
import { logLockName } from './log-lock.queries';

describe('log lock name', () => {
  it('is the name the sync has always hashed (run-lock.ts before the database testing C1/C2 fix): sync:<projectId>:<logType>', () => {
    expect(logLockName('7d1f0e9c-0000-4000-8000-000000000001:SD')).toBe('sync:7d1f0e9c-0000-4000-8000-000000000001:SD');
  });
});
