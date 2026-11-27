'use client';

import { useState } from 'react';
import type { Project } from '@innovo/contracts';
import { Button, Card, CheckboxGroup, Skeleton, useToast } from '@innovo/ui';
import { useSetMembers, useUsers } from '../hooks/use-projects-admin';
import { settingsMessages } from '../messages';

const m = settingsMessages.members;

/** Who can see the project: administrators always can; the rest are picked here. */
export function MembersCard({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const users = useUsers();
  const save = useSetMembers(project.id);
  const toast = useToast();
  const [chosen, setChosen] = useState<string[]>([...project.memberIds]);
  const options = (users.data ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }));
  return (
    <Card title={m.title} description={m.description}>
      <div className="space-y-4">
        {users.isPending && <Skeleton className="h-16 w-full" />}
        {users.isError && (
          <p role="alert" className="text-sm font-medium">
            {m.usersError}
          </p>
        )}
        {users.data && options.length === 0 && <p className="text-sm text-fg-muted">{m.none}</p>}
        {options.length > 0 && (
          <CheckboxGroup legend={m.legend} columns={2} variant="flat" options={options} value={chosen} onChange={setChosen} disabled={readOnly} />
        )}
        {save.isError && (
          <p role="alert" className="text-sm font-medium">
            {m.failed}
          </p>
        )}
        {!readOnly && options.length > 0 && (
          <Button
            loading={save.isPending}
            onClick={() => save.mutate(chosen, { onSuccess: () => toast.show({ tone: 'success', title: m.saved }) })}
          >
            {m.save}
          </Button>
        )}
      </div>
    </Card>
  );
}
