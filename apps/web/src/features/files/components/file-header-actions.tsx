'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { FileAction, FileDetail } from '@innovo/contracts';
import { Button } from '@innovo/ui';
import { actionMessages } from '../messages';

const preloadDialog = () => import('./file-action-dialog');
/** The confirm dialog loads when a button is reached, not with the page. */
const FileActionDialog = dynamic(() => preloadDialog().then((mod) => mod.FileActionDialog), { ssr: false });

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
        <Button
          key={o.action}
          variant={o.variant}
          onPointerEnter={() => void preloadDialog()}
          onFocus={() => void preloadDialog()}
          onClick={() => setOpen(o.action)}
        >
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
