import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useDecideRows, useFileAction } from './use-files';

afterEach(cleanup);

it('runs a file action once for a double click: the second undo or delete would be refused after the first', async () => {
  const runFileAction = vi.fn<ApiClient['runFileAction']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useFileAction('f1', 'DELETE');
      return () => m.mutate();
    }, { runFileAction }),
  );
  await settle();
  expect(runFileAction).toHaveBeenCalledTimes(1);
});

it('a file action is done when it answers, while the screens are read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.files());
    const m = useFileAction('f1', 'UNDO');
    return () => m.mutate(undefined, { onSuccess: done });
  }, { runFileAction: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it('a review decision is done when it answers, while the screens are read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.kpis('p1', { logType: 'SD' }));
    const m = useDecideRows();
    return () => m.mutate({ ids: ['r1'], decision: 'ACCEPTED' }, { onSuccess: done });
  }, { decideReviewRows: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it('sends every review decision, also two whose undo toasts close together (leaving the page sends them all)', async () => {
  const decideReviewRows = vi.fn<ApiClient['decideReviewRows']>(hang);
  const button = renderAction(() => {
    const m = useDecideRows();
    return () => {
      void m.mutateAsync({ ids: ['r1'], decision: 'ACCEPTED' });
      void m.mutateAsync({ ids: ['r2'], decision: 'REJECTED' });
    };
  }, { decideReviewRows });
  button.click();
  await settle();
  expect(decideReviewRows).toHaveBeenCalledTimes(2);
});
