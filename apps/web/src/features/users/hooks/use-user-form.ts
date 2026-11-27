'use client';

import { useState } from 'react';
import type { CreatedUser, User } from '@innovo/contracts';
import {
  checkCreate,
  checkEdit,
  draftOf,
  emptyDraft,
  saveFailure,
  type DraftErrors,
  type UserDraft,
} from '../lib/user-form';
import { useCreateUser, useUpdateUser } from './use-users';

interface Options {
  /** The user being edited; undefined creates a new one. */
  user?: User | undefined;
  domain: string;
  onCreated: (created: CreatedUser) => void;
  onUpdated: (user: User) => void;
}

/** Draft, validation and save of the create / edit dialog. API field errors are shown on the field they name. */
export function useUserForm({ user, domain, onCreated, onUpdated }: Options) {
  const create = useCreateUser();
  const update = useUpdateUser();
  const [draft, setDraft] = useState<UserDraft>(() => (user ? draftOf(user) : emptyDraft()));
  const [errors, setErrors] = useState<DraftErrors>({});

  const change = <K extends keyof UserDraft>(key: K, value: UserDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
  };

  const submit = () => {
    const found = user ? checkEdit(draft) : checkCreate(draft, domain);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const fail = (error: unknown) => setErrors(saveFailure(error, domain));
    const name = draft.name.trim();
    if (user) {
      const input = { name, role: draft.role, projectIds: draft.projectIds };
      update.mutate({ userId: user.id, input }, { onSuccess: onUpdated, onError: fail });
      return;
    }
    const input = { ...draft, name, email: draft.email.trim() };
    create.mutate(input, { onSuccess: onCreated, onError: fail });
  };

  return { draft, errors, change, submit, saving: create.isPending || update.isPending };
}
