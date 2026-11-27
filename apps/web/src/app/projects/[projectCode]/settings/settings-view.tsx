'use client';

import { FilesTable, ReviewRows } from '@/features/files';
import { UploadExcelButton } from '@/features/import';
import { ProjectSettingsPage } from '@/features/projects-admin';

/** Composes the project page from its features: a feature never imports another feature, the route does. */
export function SettingsView({ projectCode }: { projectCode: string }) {
  return (
    <ProjectSettingsPage
      projectCode={projectCode}
      files={(projectId, title) => <FilesTable projectId={projectId} title={title} />}
      review={(projectId) => <ReviewRows projectId={projectId} />}
      upload={(label) => <UploadExcelButton label={label} />}
    />
  );
}
