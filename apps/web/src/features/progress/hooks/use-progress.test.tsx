import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useExportMonth, useRecloseMonth } from './use-progress';

afterEach(cleanup);

const reclose = { month: '2026-11', logType: 'SD', reason: 'The consultant codes were wrong' } as const;

it('re-closes a month once for a double click: a second request would make a second version', async () => {
  const recloseMonth = vi.fn<ApiClient['recloseMonth']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useRecloseMonth('p1');
      return () => m.mutate(reclose);
    }, { recloseMonth }),
  );
  await settle();
  expect(recloseMonth).toHaveBeenCalledTimes(1);
});

it('a re-close is done when it answers, while the project is read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.kpis('p1', { logType: 'SD' }));
    const m = useRecloseMonth('p1');
    return () => m.mutate(reclose, { onSuccess: done });
  }, { recloseMonth: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it('downloads one file for a double click', async () => {
  const exportSnapshot = vi.fn<ApiClient['exportSnapshot']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useExportMonth('p1', 'i128');
      return () => m.mutate({ month: '2026-11', logType: 'SD', format: 'xlsx' });
    }, { exportSnapshot }),
  );
  await settle();
  expect(exportSnapshot).toHaveBeenCalledTimes(1);
});
