'use client';

import { useState, type ReactNode } from 'react';
import type { ProjectDeletePreview } from '@innovo/contracts';
import { Button, ErrorState, Input, Modal, Skeleton, TypeToArm, useToast } from '@innovo/ui';
import { ApiError, busyMessageOf } from '@/shared/api';
import { deleteMessages, removedLines } from '../delete-messages';
import { useDeletePreview, useDeleteProject } from '../hooks/use-delete-project';

const m = deleteMessages.dialog;

export interface DeletableProject {
  id: string;
  code: string;
  name: string;
}

interface Props {
  project: DeletableProject;
  onClose: () => void;
  /** The project is gone: the caller leaves for /projects. */
  onDeleted: () => void;
}

function Removed({ preview }: { preview: ProjectDeletePreview }) {
  return (
    <ul aria-label={m.listLabel} className="list-disc space-y-1 ps-5 text-sm">
      {removedLines(preview).map((line) => (
        <li key={line.key}>{line.text}</li>
      ))}
    </ul>
  );
}

function Footer({ busy, onCancel, children }: { busy: boolean; onCancel: () => void; children: ReactNode }) {
  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>
        {m.cancel}
      </Button>
      {children}
    </>
  );
}

/** What goes: loading, failed (with retry) or the list. */
function Preview({ preview }: { preview: ReturnType<typeof useDeletePreview> }) {
  if (preview.isPending) return <Skeleton className="h-32 w-full" aria-label={m.loading} />;
  if (preview.isError) return <ErrorState title={m.previewError} message={busyMessageOf(preview.error)} onRetry={() => void preview.refetch()} />;
  return <Removed preview={preview.data} />;
}

/** The code field: a wrong character says so; a correct start does not (the button fill shows the progress). */
function CodeField({ code, typed, disabled, onChange }: { code: string; typed: string; disabled: boolean; onChange: (v: string) => void }) {
  const text = typed.trim();
  const wrong = text !== '' && text !== code && !code.startsWith(text);
  return (
    <Input
      label={m.confirmLabel(code)}
      hint={m.confirmHint}
      value={typed}
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      error={wrong ? m.mismatch : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

const failureOf = (error: unknown): string =>
  error instanceof ApiError && error.code === 'PROJECT_BUSY' ? m.busy : m.failed;

/**
 * Asks the server what deleting removes, lists exactly that, and only arms the Delete button as the Project Code
 * is typed (type-to-arm). Nothing is deleted before.
 */
export function DeleteProjectDialog({ project, onClose, onDeleted }: Props) {
  const toast = useToast();
  const preview = useDeletePreview(project.id);
  const remove = useDeleteProject(project.id);
  const [typed, setTyped] = useState('');
  const go = () =>
    remove.mutate(undefined, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: m.done(project.code) });
        onDeleted();
      },
    });
  const footer = (
    <Footer busy={remove.isPending} onCancel={onClose}>
      <TypeToArm code={project.code} typed={typed} ready={preview.data !== undefined} busy={remove.isPending} onConfirm={go} unarmedLabel={m.unarmed} armedLabel={m.armed} />
    </Footer>
  );
  return (
    <Modal open busy={remove.isPending} onClose={onClose} title={m.title(project.code)} footer={footer} size="sm">
      <div className="space-y-4 text-sm">
        <p className="font-medium">{m.intro(project.name)}</p>
        <Preview preview={preview} />
        <p>{m.sharePoint}</p>
        <p className="text-fg-muted">{m.after}</p>
        <CodeField code={project.code} typed={typed} disabled={remove.isPending} onChange={setTyped} />
        {remove.isError && (
          <p role="alert" className="font-medium">
            {failureOf(remove.error)}
          </p>
        )}
      </div>
    </Modal>
  );
}
