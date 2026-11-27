'use client';

import { Button, Disclosure, Icon, Input, PasswordInput } from '@innovo/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CHANGE_PASSWORD_PATH, safeNextPath, useMe } from '@/shared/session';
import { AuthFrame } from './auth-frame';
import { useDemoAccounts, useLogin } from '../hooks/use-auth';
import { useEarlyInput } from '../hooks/use-early-input';
import { centreOf, revealFrom } from '../lib/reveal';
import { checkLogin, loginFailure, type FieldErrors, type LoginDraft } from '../lib/validation';
import { authMessages as m } from '../messages';

/**
 * Sends a signed-in user on: to the page they asked for, or to change a temporary password first. Right after a
 * sign-in the new page opens from the button (the rings reveal); a visitor already signed in just moves on.
 */
function useLeaveWhenSignedIn(origin: RefObject<HTMLElement | null>, justSignedIn: boolean): void {
  const { me } = useMe();
  const router = useRouter();
  const mustChange = me?.mustChangePassword;
  const signedIn = me !== undefined;
  const reveal = useRef(justSignedIn);
  useEffect(() => {
    reveal.current = justSignedIn;
  });
  useEffect(() => {
    if (!signedIn) return;
    const next = new URLSearchParams(window.location.search).get('next');
    const go = () => router.replace(mustChange ? CHANGE_PASSWORD_PATH : safeNextPath(next));
    revealFrom(reveal.current ? centreOf(origin.current) : null, go);
  }, [signedIn, mustChange, router, origin]);
}

/** Demo logins from the API: the mock lists its seeded accounts, a live API answers with none (nothing renders). */
function DemoAccounts({ onPick }: { onPick: (email: string, password: string) => void }) {
  const accounts = useDemoAccounts().data ?? [];
  if (accounts.length === 0) return null;
  return (
    // The app's Disclosure (chevron that turns), not the browser's black triangle (D54).
    <Disclosure title={m.login.demoTitle} className="mt-4 text-sm">
      <p className="text-xs text-fg-muted">{m.login.demoNote}</p>
      <ul className="mt-2 flex flex-col gap-1">
        {accounts.map(({ name, email, password }) => (
          <li key={email}>
            <Button variant="ghost" size="sm" fullWidth onClick={() => onPick(email, password)}>
              {name}: {email}
            </Button>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/** The reserved slot above the fields: the error appears here, nothing moves when it does. */
function ErrorSlot({ message }: { message: string | null }) {
  return (
    <div className="min-h-0">
      {message && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
          <span>{message}</span>
        </p>
      )}
    </div>
  );
}

function useLoginForm() {
  const login = useLogin();
  const [draft, setDraft] = useState<LoginDraft>({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<keyof LoginDraft>>({});
  const inputRef = useEarlyInput(setDraft);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // One request at a time: Enter or a second click while signing in does nothing.
    if (login.isPending || login.isSuccess) return;
    const found = checkLogin(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    login.mutate({ email: draft.email.trim(), password: draft.password });
  };
  const change = (key: keyof LoginDraft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  return { login, draft, setDraft, errors, submit, change, inputRef };
}

/**
 * Sign in (v4 §14.3, amended 27 Nov): while the request runs the button stays full width, is unavailable (aria-disabled,
 * no clicks, Enter ignored by the form) and shows a turning arc with "Signing in…"; the background rings pulse; on
 * success the app opens from the button; on error the button comes back and the message appears in the reserved slot.
 * The arc keeps turning under reduced motion (a progress indicator is essential motion).
 */
function SubmitButton({ busy, buttonRef }: { busy: boolean; buttonRef: RefObject<HTMLButtonElement | null> }) {
  return (
    <div className="flex h-11 justify-center">
      <Button
        ref={buttonRef}
        type="submit"
        fullWidth
        magnetic={!busy}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        className={busy ? 'pointer-events-none opacity-80' : undefined}
      >
        {busy && <ProgressArc />}
        <span aria-hidden={busy || undefined}>{busy ? m.login.signingIn : m.login.submit}</span>
        {busy && <span className="sr-only">{m.login.submit}</span>}
      </Button>
    </div>
  );
}

function ProgressArc() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 animate-spin">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M12 2a10 10 0 0 1 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function LoginPage() {
  const { login, draft, setDraft, errors, submit, change, inputRef } = useLoginForm();
  const button = useRef<HTMLButtonElement>(null);
  useLeaveWhenSignedIn(button, login.isSuccess);
  const busy = login.isPending || login.isSuccess;
  return (
    <AuthFrame title={m.login.title} description={m.login.intro} layout="split" tagline={m.login.tagline} busy={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <ErrorSlot message={login.isError ? loginFailure(login.error) : null} />
        <Input
          label={m.login.email}
          type="email"
          autoComplete="username"
          aria-required
          ref={inputRef('email')}
          value={draft.email}
          error={errors.email}
          onChange={(e) => change('email', e.target.value)}
        />
        <PasswordInput
          label={m.login.password}
          autoComplete="current-password"
          aria-required
          ref={inputRef('password')}
          value={draft.password}
          error={errors.password}
          onChange={(e) => change('password', e.target.value)}
        />
        <SubmitButton busy={busy} buttonRef={button} />
      </form>
      <DemoAccounts onPick={(email, password) => setDraft({ email, password })} />
    </AuthFrame>
  );
}
