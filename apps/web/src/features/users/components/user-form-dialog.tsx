'use client';

import type { FormEvent } from 'react';
import type { CreatedUser, ProjectSummary, Role, User } from '@innovo/contracts';
import { Button, Icon, Input, Modal, MultiPick, Select } from '@innovo/ui';
import { RoleGuide } from './role-guide';
import { useUserForm } from '../hooks/use-user-form';
import { ROLE_OPTIONS } from '../lib/user-form';
import { usersMessages as m } from '../messages';

interface UserFormDialogProps {
  /** The user to edit; omit to create one. */
  user?: User | undefined;
  /** Your own account: an administrator cannot demote themselves (the API refuses it too). */
  own?: boolean;
  domain: string;
  projects: readonly ProjectSummary[];
  onClose: () => void;
  onCreated: (created: CreatedUser) => void;
  onUpdated: (user: User) => void;
}

const FORM_ID = 'user-form';

type FormState = ReturnType<typeof useUserForm>;

/** The role select with the short "what each role can do" list next to it. */
function RoleField({ role, own, onChange }: { role: Role; own: boolean; onChange: (role: Role) => void }) {
  return (
    <>
      <Select
        label={m.form.role}
        options={ROLE_OPTIONS}
        value={role}
        disabled={own}
        hint={own ? m.ownRole : undefined}
        onValueChange={(v) => onChange(ROLE_OPTIONS.find((o) => o.value === v)?.value ?? role)}
      />
      <RoleGuide selected={role} />
    </>
  );
}

function UserFields({ user, own = false, domain, projects, form }: Pick<UserFormDialogProps, 'user' | 'own' | 'domain' | 'projects'> & { form: FormState }) {
  const { draft, errors, change } = form;
  return (
    <>
      <Input
        label={m.form.email}
        type="email"
        autoComplete="off"
        required
        disabled={user !== undefined}
        hint={user ? undefined : m.form.emailHint(domain)}
        value={draft.email}
        error={errors.email}
        onChange={(e) => change('email', e.target.value)}
      />
      <Input
        label={m.form.name}
        autoComplete="off"
        required
        value={draft.name}
        error={errors.name}
        onChange={(e) => change('name', e.target.value)}
      />
      <RoleField role={draft.role} own={own} onChange={(role) => change('role', role)} />
      <MultiPick
        label={m.form.projects}
        hint={m.form.projectsHint}
        placeholder={m.form.addProject}
        noneText={m.form.noneChosen}
        allChosenText={m.form.allChosen}
        options={projects.map((p) => ({ value: p.id, hint: p.code, label: p.name }))}
        value={draft.projectIds}
        onChange={(ids) => change('projectIds', ids)}
      />
    </>
  );
}

/** Create (e-mail, name, role, projects) or edit (name, role, projects) one account. */
export function UserFormDialog(props: UserFormDialogProps) {
  const { user, own, domain, projects, onClose } = props;
  const form = useUserForm(props);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    form.submit();
  };
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={form.saving}>
        {m.form.cancel}
      </Button>
      <Button type="submit" form={FORM_ID} loading={form.saving}>
        {user ? m.edit.submit : m.create.submit}
      </Button>
    </>
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={user ? m.edit.title(user.name) : m.create.title}
      description={user ? undefined : m.create.description}
      footer={footer}
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {form.errors.form && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
            <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
            <span>{form.errors.form}</span>
          </p>
        )}
        <UserFields user={user} own={own} domain={domain} projects={projects} form={form} />
      </form>
    </Modal>
  );
}
