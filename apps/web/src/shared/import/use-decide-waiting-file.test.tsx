import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '../api';
import { clickTwice } from '../api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '../api/test-api';
import { useDecideWaitingFile } from './use-decide-waiting-file';

afterEach(cleanup);

it('confirms a waiting file once for a double click', async () => {
  const confirmSyncRun = vi.fn<ApiClient['confirmSyncRun']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useDecideWaitingFile('p1');
      return () => m.mutate({ runId: 'r1', kind: 'confirm' });
    }, { confirmSyncRun }),
  );
  await settle();
  expect(confirmSyncRun).toHaveBeenCalledTimes(1);
});

it('is done when the decision answers, while the screens are read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.files());
    const m = useDecideWaitingFile('p1');
    return () => m.mutate({ runId: 'r1', kind: 'reject' }, { onSuccess: done });
  }, { rejectSyncRun: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});
