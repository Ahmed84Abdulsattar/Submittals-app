'use client';

import type { LogType, Permission } from '@innovo/contracts';
import { useQuery } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';
import { can, useMe } from '@/shared/session';

export interface RegisterAccess {
  /** True once the caller and the configuration are known. */
  ready: boolean;
  has: (permission: Permission) => boolean;
  /** `ALLOW_LOG_EDITS` is on and the caller holds `submittal:correct`: only then are correction controls shown. */
  canCorrect: boolean;
  /** The kill switch of corrections alone (reads and the conflict list stay available). */
  correctionsEnabled: boolean;
  /** Fields of a log type that may be corrected: the single list shared with the server. */
  correctableFields: (logType: LogType) => readonly string[];
}

/** What the caller may do on the register: from `GET /me` (shared session) and `GET /app-config`, never guessed from the role. */
export function useRegisterAccess(): RegisterAccess {
  const api = useApiClient();
  const { me } = useMe();
  const config = useQuery({ queryKey: queryKeys.appConfig(), queryFn: () => api.getAppConfig(), staleTime: 60_000 });
  const correctionsEnabled = config.data?.allowLogEdits === true;
  return {
    ready: me !== undefined && config.data !== undefined,
    has: (permission) => can(me, permission),
    correctionsEnabled,
    canCorrect: correctionsEnabled && can(me, 'submittal:correct'),
    correctableFields: (logType) => config.data?.correctableFields[logType] ?? [],
  };
}
