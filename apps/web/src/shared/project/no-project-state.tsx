'use client';

import { useRouter } from 'next/navigation';
import { Button, EmptyState } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { projectMessages } from './messages';

/** First-run empty state: uploaders get a "Go to Import" button, everyone else is told to ask an administrator. */
export function NoProjectState({ title, description, graphic }: { title: string; description: string; graphic?: boolean }) {
  const { can } = usePermissions();
  const router = useRouter();
  const canUpload = can('sync:run') || can('legacy:import');
  return (
    <EmptyState
      title={title}
      description={canUpload ? description : projectMessages.askAdministrator}
      graphic={graphic}
      action={canUpload ? <Button onClick={() => router.push('/import')}>{projectMessages.goToImport}</Button> : undefined}
    />
  );
}
