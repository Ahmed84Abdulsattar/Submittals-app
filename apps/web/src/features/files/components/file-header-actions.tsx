'use client';

import { useState } from 'react';
import type { FileAction, FileDetail } from '@innovo/contracts';
import { Button } from '@innovo/ui';
import { actionMessages } from '../messages';
import { FileActionDialog } from './file-action-dialog';

const ORDER: readonly { action: FileAction; flag: keyof FileDetail['allowed']; variant: 'secondary' | 'danger' }[] = [
  { action: 'UNDO', flag: 'undo', variant: 'secondary' },
  { action: 'REUSE', flag: 'reuse', variant: 'secondary' },
  { action: 'DELETE', flag: 'delete', variant: 'danger' },
];

/** Undo import / Use this file again / Delete: a button shows only when the file allows it; each opens a confirm dialog. */
export function FileHeaderActions({ file, onDeleted }: { file: FileDetail; onDeleted: () => void }) {
  const [open, setOpen] = useState<FileAction | null>(null);
  return (
    <>
      {ORDER.filter((o) => file.allowed[o.flag]).map((o) => (
        <Button key={o.action} variant={o.variant} onClick={() => setOpen(o.action)}>
          {actionMessages[o.action].button}
        </Button>
      ))}
      {open && (
        <FileActionDialog
          fileId={file.id}
          action={open}
          onClose={() => setOpen(null)}
          onDone={(a) => a === 'DELETE' && onDeleted()}
        />
      )}
    </>
  );
}
