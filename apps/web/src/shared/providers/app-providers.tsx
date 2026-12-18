'use client';

import type { ReactNode } from 'react';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, SessionEndedToast } from '../api';

/** Every app-wide React provider, in one place, so the root layout stays a thin route file. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ApiProvider>
      <ToastProvider>
        <SessionEndedToast />
        {children}
      </ToastProvider>
    </ApiProvider>
  );
}
