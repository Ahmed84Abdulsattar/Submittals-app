'use client';

import { useState } from 'react';
import type { Project } from '@innovo/contracts';
import { Button, Card, MultiPick, Skeleton, useToast, type MultiPickProps } from '@innovo/ui';
import { usePossibleMembers } from '@/shared/users';
import { useSetMembers } from '../hooks/use-projects-admin';
import { settingsMessages } from '../messages';

const m = settingsMessages.members;

interface MembersFieldProps {
  options: MultiPickProps['options'];
  value: readonly string[];
  onChange: (userIds: string[]) => void;
  disabled: boolean;
}

function MembersField(props: MembersFieldProps) {
  return (
    <MultiPick {...props} label={m.legend} placeholder={m.add} noneText={m.noneChosen} allChosenText={m.allChosen} wrapperClassName="max-w-2xl" />
  );
}

/** Who can see the project: administrators always can; the rest are picked here. */
export function MembersCard({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const users = usePossibleMembers();
  const save = useSetMembers(project.id);
  const toast = useToast();
  const [chosen, setChosen] = useState<string[]>([...project.memberIds]);
  const options = (users.data ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.email})`, chip: u.name }));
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
        {options.length > 0 && <MembersField options={options} value={chosen} onChange={setChosen} disabled={readOnly} />}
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
