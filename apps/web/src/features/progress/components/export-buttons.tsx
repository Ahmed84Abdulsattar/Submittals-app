'use client';

import { Button, useToast } from '@innovo/ui';
import type { LogType } from '@innovo/contracts';
import { useExportMonth } from '../hooks/use-progress';
import type { SnapshotExportFormat } from '@innovo/contracts';
import { progressMessages } from '../messages';

const text = progressMessages.export;

interface ExportButtonsProps {
  projectId: string;
  projectCode: string;
  month: string;
  logType: LogType;
}

/** Excel and PDF of the closed month in Innovo branding, built by the API from the frozen snapshot. */
export function ExportButtons({ projectId, projectCode, month, logType }: ExportButtonsProps) {
  const toast = useToast();
  const exporter = useExportMonth(projectId, projectCode);
  const run = (format: SnapshotExportFormat) =>
    exporter.mutate(
      { month, logType, format },
      {
        onSuccess: (file) => toast.show({ title: text.done(file), tone: 'success' }),
        onError: (error) => toast.show({ title: text.failedTitle, description: error.message, tone: 'error' }),
      },
    );
  const busy = exporter.isPending ? exporter.variables?.format : undefined;
  return (
    <div role="group" aria-label={text.heading} className="flex flex-wrap gap-2">
      <Button variant="secondary" icon="download" loading={busy === 'xlsx'} disabled={exporter.isPending} onClick={() => run('xlsx')}>
        {text.excel}
      </Button>
      <Button variant="secondary" icon="download" loading={busy === 'pdf'} disabled={exporter.isPending} onClick={() => run('pdf')}>
        {text.pdf}
      </Button>
    </div>
  );
}
