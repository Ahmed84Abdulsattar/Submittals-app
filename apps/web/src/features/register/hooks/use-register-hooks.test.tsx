import { cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, renderAction, settle } from '@/shared/api/test-api';
import { useDeleteAttachment, useDownloadAttachment } from './use-collaboration';
import { useCorrectionsExport } from './use-corrections';
import { useRegisterExport } from './use-export';

afterEach(cleanup);

it('removes an attachment once for a double click: the second request answers 404', async () => {
  const deleteAttachment = vi.fn<ApiClient['deleteAttachment']>(hang);
  clickTwice(renderAction(() => { const m = useDeleteAttachment('p1', 's1'); return () => m.mutate('a1'); }, { deleteAttachment }));
  await settle();
  expect(deleteAttachment).toHaveBeenCalledTimes(1);
});

it('downloads an attachment once for a double click', async () => {
  const downloadAttachment = vi.fn<ApiClient['downloadAttachment']>(hang);
  clickTwice(renderAction(() => { const m = useDownloadAttachment('p1', 's1'); return () => m.mutate('a1'); }, { downloadAttachment }));
  await settle();
  expect(downloadAttachment).toHaveBeenCalledTimes(1);
});

it('builds one register export for a double click', async () => {
  const exportSubmittals = vi.fn<ApiClient['exportSubmittals']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useRegisterExport();
      return () => m.mutate({ projectId: 'p1', projectCode: 'i128', query: { logType: 'SD' }, period: { kind: 'whole' } });
    }, { exportSubmittals }),
  );
  await settle();
  expect(exportSubmittals).toHaveBeenCalledTimes(1);
});

it('builds one corrections export for a double click', async () => {
  const exportCorrections = vi.fn<ApiClient['exportCorrections']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useCorrectionsExport();
      return () => m.mutate({ projectId: 'p1', projectCode: 'i128', filters: { logType: 'SD' }, period: { kind: 'whole' } });
    }, { exportCorrections }),
  );
  await settle();
  expect(exportCorrections).toHaveBeenCalledTimes(1);
});
