'use client';

import type { ReactNode } from 'react';
import { ToastProvider } from '@innovo/ui';
import { ApiProvider, SessionEndedToast } from '../api';
import { CurrentProjectProvider } from '../project';

/** Every app-wide React provider, in one place, so the root layout stays a thin route file. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ApiProvider>
      <CurrentProjectProvider>
        <ToastProvider>
          <SessionEndedToast />
          {children}
        </ToastProvider>
      </CurrentProjectProvider>
    </ApiProvider>
  );
}
