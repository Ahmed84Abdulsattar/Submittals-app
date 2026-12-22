'use client';

import { useState } from 'react';
import { Button, MultiPick, useToast } from '@innovo/ui';
import { usePossibleMembers } from '@/shared/users';
import { flowMessages } from '../flow-messages';
import { useSetProjectMembers } from '../hooks/use-project-members';

const m = flowMessages.done.members;

/** The people to choose from, the chosen ones and Save. */
function MembersForm({ projectId, onSaved }: { projectId: string; onSaved: () => void }) {
  const [userIds, setUserIds] = useState<string[]>([]);
  const users = usePossibleMembers();
  const save = useSetProjectMembers();
  const options = (users.data ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.email})`, chip: u.name }));
  return (
    <section aria-label={m.legend} className="space-y-3">
      <MultiPick
        label={m.legend}
        hint={m.hint}
        placeholder={m.add}
        noneText={m.noneChosen}
        allChosenText={m.allChosen}
        options={options}
        value={userIds}
        onChange={setUserIds}
        loading={users.isPending}
        disabled={save.isPending}
      />
      {users.isError && (
        <p role="alert" className="text-sm font-medium">
          {m.usersFailed}
        </p>
      )}
      {users.data && options.length === 0 && <p className="text-sm text-fg-muted">{m.none}</p>}
      {save.isError && (
        <p role="alert" className="text-sm font-medium">
          {m.failed}
        </p>
      )}
      <Button loading={save.isPending} onClick={() => save.mutate({ projectId, userIds }, { onSuccess: onSaved })}>
        {m.save}
      </Button>
    </section>
  );
}

/** After an import created a project nobody else can see it yet: the admin picks the members right here. */
export function ProjectMembers({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  if (!open) {
    return (
      <Button variant="secondary" icon="users" onClick={() => setOpen(true)}>
        {m.open}
      </Button>
    );
  }
  const onSaved = () => {
    toast.show({ tone: 'success', title: m.saved });
    setOpen(false);
  };
  return <MembersForm projectId={projectId} onSaved={onSaved} />;
}
