'use client';

import { useState } from 'react';
import { Button, CheckboxGroup, useToast } from '@innovo/ui';
import { flowMessages } from '../flow-messages';
import { useSetProjectMembers, useUsers } from '../hooks/use-pending-projects';

const m = flowMessages.done.members;

/** After an import created a project nobody else can see it yet: the admin picks the members right here. */
export function ProjectMembers({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [userIds, setUserIds] = useState<string[]>([]);
  const users = useUsers(open);
  const save = useSetProjectMembers();
  const toast = useToast();
  if (!open) {
    return (
      <Button variant="secondary" icon="users" onClick={() => setOpen(true)}>
        {m.open}
      </Button>
    );
  }
  const options = (users.data ?? []).filter((u) => u.role !== 'ADMIN').map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }));
  const onSave = () =>
    save.mutate(
      { projectId, userIds },
      {
        onSuccess: () => {
          toast.show({ tone: 'success', title: m.saved });
          setOpen(false);
        },
      },
    );
  return (
    <section aria-label={m.legend} className="space-y-3">
      <CheckboxGroup legend={m.legend} hint={m.hint} columns={1} options={options} value={userIds} onChange={setUserIds} />
      {users.data && options.length === 0 && <p className="text-sm text-fg-muted">{m.none}</p>}
      {save.isError && (
        <p role="alert" className="text-sm font-medium">
          {m.failed}
        </p>
      )}
      <Button loading={save.isPending} onClick={onSave}>
        {m.save}
      </Button>
    </section>
  );
}
