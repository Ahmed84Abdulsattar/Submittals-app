import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useCommitImport } from './use-import-flow';
import { usePollNow, useStartSignIn } from './use-sharepoint';

afterEach(cleanup);

it('starts one SharePoint sign-in for a double click: a second would hand out a second code', async () => {
  const startSharePointSignIn = vi.fn<ApiClient['startSharePointSignIn']>(hang);
  clickTwice(renderAction(() => { const m = useStartSignIn(); return () => m.mutate(); }, { startSharePointSignIn }));
  await settle();
  expect(startSharePointSignIn).toHaveBeenCalledTimes(1);
});

it('queues one check for a double click on Check now', async () => {
  const pollSharePoint = vi.fn<ApiClient['pollSharePoint']>(hang);
  clickTwice(renderAction(() => { const m = usePollNow('p1'); return () => m.mutate(); }, { pollSharePoint }));
  await settle();
  expect(pollSharePoint).toHaveBeenCalledTimes(1);
});

it('Check now is done when the poll answers, while the status and the project are read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.sharepointStatus());
    useScreenQuery(queryKeys.sourceFiles('p1'));
    const m = usePollNow('p1');
    return () => m.mutate(undefined, { onSuccess: done });
  }, { pollSharePoint: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it('an import shows its result when it answers, while the screens are read again behind it', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.files());
    const m = useCommitImport();
    return () => m.mutate({ uploadId: 'u1', input: { logType: 'SD', projectCode: 'i128' } }, { onSuccess: done });
  }, { commitImport: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});
