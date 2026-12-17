'use client';

import { Button, useToast } from '@innovo/ui';
import type { LogType } from '@innovo/contracts';
import { useAvailableLogTypes, useExportMonth, type ExportInput } from '../hooks/use-progress';
import { progressMessages } from '../messages';

const text = progressMessages.export;

interface ExportButtonsProps {
  projectId: string;
  projectCode: string;
  month: string;
  logType: LogType;
}

/** Excel and PDF of the closed month in Innovo branding, built by the API from the frozen snapshot; every log in one PDF too. */
export function ExportButtons({ projectId, projectCode, month, logType }: ExportButtonsProps) {
  const toast = useToast();
  const exporter = useExportMonth(projectId, projectCode);
  const severalLogs = (useAvailableLogTypes(projectId).logTypes?.length ?? 0) > 1;
  const run = (format: ExportInput['format'], log: ExportInput['logType'] = logType) =>
    exporter.mutate(
      { month, logType: log, format },
      {
        onSuccess: (file) => toast.show({ title: text.done(file), tone: 'success' }),
        onError: (error) => toast.show({ title: text.failedTitle, description: error.message, tone: 'error' }),
      },
    );
  const asked = exporter.isPending ? exporter.variables : undefined;
  const busy = asked?.logType === 'ALL' ? 'all' : asked?.format;
  return (
    <div role="group" aria-label={text.heading} className="flex flex-wrap gap-2">
      <Button variant="secondary" icon="download" loading={busy === 'xlsx'} disabled={exporter.isPending} onClick={() => run('xlsx')}>
        {text.excel}
      </Button>
      <Button variant="secondary" icon="download" loading={busy === 'pdf'} disabled={exporter.isPending} onClick={() => run('pdf')}>
        {text.pdf}
      </Button>
      {severalLogs && (
        <Button variant="secondary" icon="download" loading={busy === 'all'} disabled={exporter.isPending} onClick={() => run('pdf', 'ALL')}>
          {text.allLogs}
        </Button>
      )}
    </div>
  );
}
