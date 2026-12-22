'use client';

import type { SharePointStatus, SourceFileRef } from '@innovo/contracts';
import { Button, Card, DataTable, ErrorState, Skeleton, formatDateTime, useToast, type Column } from '@innovo/ui';
import { useSourceFiles } from '../hooks/use-sync';
import { usePollNow, useSharePointStatus, useStartSignIn } from '../hooks/use-sharepoint';
import { sharePointMessages as m } from '../sharepoint-messages';
import { SharePointDeviceCodeCard } from './sharepoint-device-code';
import { busyMessageOf } from '@/shared/api';

type Folder = SharePointStatus['folders'][number];

function SharePointSummary({ status }: { status: SharePointStatus }) {
  const rows: [string, string][] = [
    [m.fields.sync, status.enabled ? m.enabled : m.disabled],
    [m.fields.mode, status.auth ? m.mode[status.auth] : '-'],
    [m.fields.signIn, m.states[status.signIn.state]],
    [m.fields.account, status.account ?? '-'],
    [m.fields.lastPoll, status.lastPollAt ? formatDateTime(status.lastPollAt) : m.never],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-fg-muted">{label}</dt>
          <dd className="break-words text-sm font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function folderColumns(files: readonly SourceFileRef[]): readonly Column<Folder>[] {
  const current = (f: Folder) =>
    files.find((file) => file.logType === f.logType && file.origin === 'SHAREPOINT');
  return [
    { id: 'log', header: m.folders.columns.log, cell: (f) => m.folders.logTypes[f.logType] },
    { id: 'folder', header: m.folders.columns.folder, cell: (f) => f.path, className: 'min-w-40' },
    { id: 'file', header: m.folders.columns.file, cell: (f) => current(f)?.fileName ?? m.folders.none },
    { id: 'eTag', header: m.folders.columns.eTag, cell: (f) => current(f)?.eTag ?? m.folders.none },
  ];
}

function Folders({ status, projectId }: { status: SharePointStatus; projectId: string | null }) {
  const files = useSourceFiles(projectId ?? '');
  return (
    <DataTable
      caption={m.folders.caption}
      columns={folderColumns(projectId ? (files.data?.items ?? []) : [])}
      rows={status.folders}
      getRowId={(f) => f.logType}
    />
  );
}

function Actions({ status, projectId }: { status: SharePointStatus; projectId: string | null }) {
  const toast = useToast();
  const signIn = useStartSignIn();
  const poll = usePollNow(projectId);
  const delegated = status.auth === 'delegated';
  const state = status.signIn.state;
  const check = () => {
    toast.show({ tone: 'info', title: m.checking });
    poll.mutate(undefined, { onError: () => toast.show({ tone: 'error', title: m.checkFailed }) });
  };
  const start = () =>
    signIn.mutate(undefined, { onError: () => toast.show({ tone: 'error', title: m.signInFailed }) });
  return (
    <div className="flex flex-wrap gap-2">
      {delegated && (
        <Button variant={state === 'SIGNED_IN' ? 'secondary' : 'primary'} loading={signIn.isPending} disabled={poll.isPending} onClick={start}>
          {state === 'SIGNED_OUT' ? m.signIn : m.signInAgain}
        </Button>
      )}
      <Button
        variant="secondary"
        icon="revise"
        loading={poll.isPending}
        disabled={(delegated && state !== 'SIGNED_IN') || signIn.isPending}
        onClick={check}
      >
        {m.checkNow}
      </Button>
    </div>
  );
}

function Connected({ status, projectId }: { status: SharePointStatus; projectId: string | null }) {
  const challenge = status.signIn.state === 'PENDING' ? status.signIn.challenge : null;
  return (
    <div className="space-y-4">
      <SharePointSummary status={status} />
      {challenge && <SharePointDeviceCodeCard key={challenge.userCode} challenge={challenge} />}
      <Actions status={status} projectId={projectId} />
      <h3 className="pt-2 text-base font-semibold">{m.folders.title}</h3>
      <Folders status={status} projectId={projectId} />
    </div>
  );
}

/**
 * Admin section, always the last of the Import hub: state of the SharePoint connection, device-code sign-in and "Check
 * now" (ADR-0008). When sync is off it is one status row: manual upload is the fallback.
 */
export function SharePointPanel({ projectId }: { projectId: string | null }) {
  const status = useSharePointStatus();
  if (status.isPending) {
    return (
      <Card title={m.title}>
        <div role="status" aria-label={m.loading}>
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
    );
  }
  const off = status.data !== undefined && !status.data.enabled;
  return (
    <Card title={m.title} description={off ? undefined : m.description}>
      {status.isError && <ErrorState title={m.loadError} message={busyMessageOf(status.error)} onRetry={() => void status.refetch()} />}
      {off && (
        <p role="status" className="text-sm text-fg-muted">
          {m.off}
        </p>
      )}
      {status.data?.enabled && <Connected status={status.data} projectId={projectId} />}
    </Card>
  );
}
