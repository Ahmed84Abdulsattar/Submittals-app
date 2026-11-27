'use client';

import { ErrorState, Spinner } from '@innovo/ui';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { busyMessageOf, isApiUnreachable } from '../api';
import { ApiOfflineScreen } from '../feedback';
import { decideAccess } from './access';
import { sessionMessages as text } from './messages';
import { CHANGE_PASSWORD_PATH, loginPathFor } from './routes';
import { useMe } from './use-me';

/**
 * Keeps signed-out visitors out: no session means /login (remembering where they were going), a temporary
 * password means /change-password. Screens below it can rely on a signed-in user.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, isLoading, unauthenticated, error, refetch } = useMe();
  const failed = error !== null && !me;
  const access = decideAccess({ pathname, me, isLoading: isLoading && !failed, unauthenticated });
  const redirect = failed || access.kind !== 'redirect' ? null : access.to;

  useEffect(() => {
    if (redirect === null) return;
    router.replace(
      redirect === 'login' ? loginPathFor(pathname, window.location.search) : CHANGE_PASSWORD_PATH,
    );
  }, [redirect, pathname, router]);

  if (failed && access.kind !== 'allow') {
    if (isApiUnreachable(error)) return <ApiOfflineScreen onRetry={() => void refetch()} />;
    return (
      <ErrorState
        title={text.loadFailedTitle}
        message={busyMessageOf(error) ?? text.loadFailedMessage}
        onRetry={() => void refetch()}
      />
    );
  }
  if (access.kind !== 'allow') {
    return (
      <div className="flex justify-center py-16">
        <Spinner size={28} label={text.checking} />
      </div>
    );
  }
  return <>{children}</>;
}
