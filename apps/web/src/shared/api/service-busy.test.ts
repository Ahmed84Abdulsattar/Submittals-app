import { describe, expect, it } from 'vitest';
import { ApiError, SERVICE_BUSY_MESSAGE, busyMessageOf, isApiUnreachable, isServiceBusy } from './errors';

const busy = () =>
  new ApiError(503, '/kpis', { type: 'about:blank', title: 'Service busy', status: 503, code: 'SERVICE_BUSY', detail: 'Retry in 5 s' });

describe('SERVICE_BUSY (503 + Retry-After, capacity guards)', () => {
  it('says the server is busy, not that it cannot be reached', () => {
    expect(isServiceBusy(busy())).toBe(true);
    expect(isApiUnreachable(busy())).toBe(false);
    expect(busy().reason).toEqual({ code: 'SERVICE_BUSY', message: 'The server is busy. Try again in a moment.' });
    expect(busyMessageOf(busy())).toBe(SERVICE_BUSY_MESSAGE);
  });

  it('keeps a bare 503 from the forwarder as unreachable and other errors as they were', () => {
    const gateway = new ApiError(503, '/kpis');
    expect(isServiceBusy(gateway)).toBe(false);
    expect(isApiUnreachable(gateway)).toBe(true);
    expect(busyMessageOf(gateway)).toBeUndefined();
    expect(busyMessageOf(new TypeError('Failed to fetch'))).toBeUndefined();
    expect(busyMessageOf(null)).toBeUndefined();
  });
});
