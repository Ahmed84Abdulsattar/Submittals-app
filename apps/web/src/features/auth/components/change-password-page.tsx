'use client';

import { checkPassword } from '@innovo/contracts';
import { Button, Icon, PasswordInput, useToast } from '@innovo/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { sessionMessages, useLogout, useMe } from '@/shared/session';
import { AuthFrame } from './auth-frame';
import { PasswordChecklist } from './password-checklist';
import { useChangePassword } from '../hooks/use-auth';
import { useEarlyInput } from '../hooks/use-early-input';
import { changeFailure, checkChange, type ChangeDraft, type FieldErrors } from '../lib/validation';
import { authMessages as m } from '../messages';

const EMPTY: ChangeDraft = { currentPassword: '', newPassword: '', confirm: '' };
type Errors = FieldErrors<keyof ChangeDraft | 'form'>;

function ErrorNotice({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
      <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function useChangeForm(forced: boolean, email: string | undefined) {
  const router = useRouter();
  const toast = useToast();
  const change = useChangePassword();
  const [draft, setDraft] = useState<ChangeDraft>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const inputRef = useEarlyInput(setDraft);
  const edit = (key: keyof ChangeDraft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
  };
  const onSuccess = () => {
    setDraft(EMPTY);
    if (forced) router.replace('/');
    else toast.show({ tone: 'success', title: m.change.saved });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = checkChange(draft, email);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input = { currentPassword: draft.currentPassword, newPassword: draft.newPassword };
    change.mutate(input, { onSuccess, onError: (error) => setErrors(changeFailure(error)) });
  };
  const failed = checkPassword(draft.newPassword, { email, currentPassword: draft.currentPassword || undefined });
  return { draft, errors, edit, submit, failed, inputRef, saving: change.isPending };
}

type FieldsProps = Pick<ReturnType<typeof useChangeForm>, 'draft' | 'errors' | 'edit' | 'failed' | 'inputRef'>;

function PasswordFields({ draft, errors, edit, failed, inputRef }: FieldsProps) {
  return (
    <>
      <PasswordInput
        label={m.change.current}
        autoComplete="current-password"
        required
        ref={inputRef('currentPassword')}
        value={draft.currentPassword}
        error={errors.currentPassword}
        onChange={(e) => edit('currentPassword', e.target.value)}
      />
      <PasswordInput
        label={m.change.next}
        autoComplete="new-password"
        required
        ref={inputRef('newPassword')}
        value={draft.newPassword}
        error={errors.newPassword}
        onChange={(e) => edit('newPassword', e.target.value)}
      />
      <PasswordChecklist failed={failed} />
      <PasswordInput
        label={m.change.confirm}
        autoComplete="new-password"
        required
        ref={inputRef('confirm')}
        value={draft.confirm}
        error={errors.confirm}
        onChange={(e) => edit('confirm', e.target.value)}
      />
    </>
  );
}

/** The forced screen has no user menu: this is the way out for someone who cannot change the password now. */
function SignOut() {
  const logout = useLogout();
  return (
    <div className="mt-4 flex flex-col gap-2">
      <Button variant="ghost" fullWidth loading={logout.isPending} onClick={() => logout.mutate()}>
        {sessionMessages.logOut}
      </Button>
      {logout.isError && <ErrorNotice message={sessionMessages.logOutFailed} />}
    </div>
  );
}

/** Forced at the first login (temporary password) and available any time from the user menu. */
export function ChangePasswordPage() {
  const { me } = useMe();
  const forced = me?.mustChangePassword === true;
  const form = useChangeForm(forced, me?.email);
  return (
    <AuthFrame
      title={forced ? m.change.forcedTitle : m.change.title}
      description={forced ? m.change.forcedIntro : m.change.intro}
    >
      <form onSubmit={form.submit} noValidate className="flex flex-col gap-4">
        {form.errors.form && <ErrorNotice message={form.errors.form} />}
        <PasswordFields
          draft={form.draft}
          errors={form.errors}
          edit={form.edit}
          failed={form.failed}
          inputRef={form.inputRef}
        />
        <Button type="submit" loading={form.saving} fullWidth>
          {m.change.submit}
        </Button>
      </form>
      {forced && <SignOut />}
    </AuthFrame>
  );
}
