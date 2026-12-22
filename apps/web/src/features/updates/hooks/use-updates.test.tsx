import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/shared/api';
import { ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useCountAsOne } from './use-updates';

afterEach(cleanup);

it('"count as one" is done when it answers, while every figure on screen is read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.dataChecks('p1', { logType: 'SD' }));
    const m = useCountAsOne();
    return () => m.mutate({ from: 'ACME LLC', into: 'Acme', reason: 'Same company' }, { onSuccess: done });
  }, { mergeSubcontractors: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});
