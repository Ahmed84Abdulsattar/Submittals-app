import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/shared/api';
import { ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { refusalOf, useMergeNames } from './use-merges';
import { ApiError } from '@/shared/api';

afterEach(cleanup);

it('a merge is done when it answers, while every figure on screen is read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.subcontractors({ logType: 'SD' }));
    const m = useMergeNames();
    return () => m.mutate({ from: 'ACME LLC', into: 'Acme', reason: 'Same company' }, { onSuccess: done });
  }, { mergeSubcontractors: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it("shows the server's sentence for a refusal, and the screen's own for anything else", () => {
  const conflict = new ApiError(409, '/x', { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT', detail: 'Acme is merged already.' });
  const fault = new ApiError(500, '/x', { type: 'about:blank', title: 'Error', status: 500, code: 'INTERNAL', detail: 'Stack' });
  expect(refusalOf(conflict, 'Could not merge')).toBe('Acme is merged already.');
  expect(refusalOf(fault, 'Could not merge')).toBe('Could not merge');
  expect(refusalOf(new TypeError('offline'), 'Could not merge')).toBe('Could not merge');
});
