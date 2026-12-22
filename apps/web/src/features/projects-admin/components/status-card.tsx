'use client';

import { useState } from 'react';
import type { Project } from '@innovo/contracts';
import { Button, Modal, useToast } from '@innovo/ui';
import { useUpdateProject } from '../hooks/use-projects-admin';
import { settingsMessages } from '../messages';

const m = settingsMessages.status;

type Kind = 'activate' | 'archive';

const titles: Record<Kind, string> = { activate: m.activateTitle, archive: m.archiveTitle };

const bodyOf = (kind: Kind, project: Project): string =>
  kind === 'archive' ? m.archiveBody(project.name) : m.activateBody(project.name);

function ConfirmDialog({ kind, project, onClose }: { kind: Kind; project: Project; onClose: () => void }) {
  const op = useUpdateProject(project.id);
  const toast = useToast();
  const done = () => {
    toast.show({ tone: 'success', title: m.done[kind] });
    onClose();
  };
  const go = () => op.mutate({ status: kind === 'archive' ? 'ARCHIVED' : 'ACTIVE' }, { onSuccess: done });
  const footer = (
    <>
      <Button variant="secondary" disabled={op.isPending} onClick={onClose}>
        {m.cancel}
      </Button>
      <Button variant={kind === 'archive' ? 'danger' : 'primary'} loading={op.isPending} onClick={go}>
        {m[kind]}
      </Button>
    </>
  );
  return (
    <Modal open busy={op.isPending} onClose={onClose} title={titles[kind]} footer={footer} size="sm">
      <p className="text-sm">{bodyOf(kind, project)}</p>
      {op.isError && (
        <p role="alert" className="mt-3 text-sm font-medium">
          {m.failed}
        </p>
      )}
    </Modal>
  );
}

/**
 * The project's one status action (Archive, or Activate for an archived project or one left pending from before), for
 * the page header actions; its status chip sits beside the title in the header's `meta` slot (D53 / D54: no card for one
 * chip and one button). Each action asks first and says what changes. There is no approval step (18 Dec 2026).
 */
export function StatusActions({ project }: { project: Project }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const action: Kind = project.status === 'ACTIVE' ? 'archive' : 'activate';
  return (
    <>
      <Button variant="secondary" onClick={() => setKind(action)}>
        {m[action]}
      </Button>
      {kind && <ConfirmDialog kind={kind} project={project} onClose={() => setKind(null)} />}
    </>
  );
}
