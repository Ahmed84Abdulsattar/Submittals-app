import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useCloseOlder, useConfirmMonth, useEditClosedReport } from './use-month-report';

afterEach(cleanup);

const text = { technicalIssues: 'Late shop drawings', actionsTaken: '', impactNotes: '' };
const nothingToFlush = () => Promise.resolve();

it('closes the older months once for a double click', async () => {
  const closeBaseline = vi.fn<ApiClient['closeBaseline']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useCloseOlder('p1');
      return () => m.mutate({ upTo: '2026-06', reason: 'Baseline before the app' });
    }, { closeBaseline }),
  );
  await settle();
  expect(closeBaseline).toHaveBeenCalledTimes(1);
});

it('confirms a month once for a double click', async () => {
  const closeMonth = vi.fn<ApiClient['closeMonth']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useConfirmMonth('p1', '2026-11', nothingToFlush);
      return () => m.mutate();
    }, { closeMonth }),
  );
  await settle();
  expect(closeMonth).toHaveBeenCalledTimes(1);
});

it('saves the notes of a closed month once for a double click: every save is a new version', async () => {
  const saveMonthReport = vi.fn<ApiClient['saveMonthReport']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useEditClosedReport('p1', '2026-11');
      return () => m.mutate({ text, reason: 'Typo in the issues' });
    }, { saveMonthReport }),
  );
  await settle();
  expect(saveMonthReport).toHaveBeenCalledTimes(1);
});

it('a confirmed month is done when the close answers, while the project is read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.months('p1', 'SD'));
    const m = useConfirmMonth('p1', '2026-11', nothingToFlush);
    return () => m.mutate(undefined, { onSuccess: done });
  }, { closeMonth: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});
