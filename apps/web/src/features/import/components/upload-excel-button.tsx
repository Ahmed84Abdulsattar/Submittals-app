'use client';

import { Button, type ButtonVariant } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { useImportProject } from '../hooks/use-import-project';
import { useUploadFlow } from '../hooks/use-upload-flow';
import { importMessages } from '../messages';
import { ImportDialog, preloadImportDialog } from './lazy-import-dialog';

interface Props {
  /** Button text; defaults to "Upload Excel". */
  label?: string;
  variant?: ButtonVariant;
}

/** "Upload Excel" with its one-step dialog, for pages outside the Import hub (the project page). Hidden without upload rights. */
export function UploadExcelButton({ label = importMessages.dialog.open, variant = 'primary' }: Props) {
  const { projectId } = useImportProject();
  const { can } = usePermissions();
  const flow = useUploadFlow(projectId);
  if (!(can('sync:run') || can('legacy:import'))) return null;
  return (
    <>
      <Button
        icon="import"
        variant={variant}
        onPointerEnter={() => void preloadImportDialog()}
        onFocus={() => void preloadImportDialog()}
        onClick={() => flow.setOpen(true)}
      >
        {label}
      </Button>
      {flow.open && (
        <ImportDialog onClose={() => flow.setOpen(false)} onImported={flow.imported} onOpenProject={flow.openProject} />
      )}
    </>
  );
}
